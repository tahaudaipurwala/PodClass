#include "services/lesson_service.hpp"

#include "services/grounding.hpp"

#include "domain/voice.hpp"

#include <nlohmann/json.hpp>

#include "audio/wav_writer.hpp"
#include "services/lesson_events.hpp"
#include "util/ids.hpp"
#include <algorithm>
#include "util/progress.hpp"
#include <chrono>
#include <cstdio>
#include <future>
#include <vector>

namespace podclass::services {

LessonService::LessonService(std::shared_ptr<storage::ILessonRepository> repository,
                             std::shared_ptr<storage::AudioStore> audio_store,
                             std::shared_ptr<providers::ILLMProvider> llm,
                             std::shared_ptr<providers::ITTSEngine> tts,
                             LessonServiceOptions options, std::shared_ptr<EventHub> events)
    : repository_(std::move(repository)),
      audio_store_(std::move(audio_store)),
      engine_(std::move(llm)),
      tts_(std::move(tts)),
      events_(std::move(events)),
      pool_(options.workers, options.max_queued, std::chrono::minutes(12)) {}

LessonService::~LessonService() {
    pool_.shutdown();
}

Result<std::string> LessonService::start(const LessonRequest& request) {
    if (auto valid =
            ExplanationEngine::validate_request(request.notes, {request.language, request.level, request.part_brief});
        !valid) {
        return valid.error();
    }
    const std::string id = util::new_lesson_id();
    // The voice is chosen now and stored, so a later change of the library cannot change an old lesson.
    const Voice* chosen = VoiceLibrary::resolve(request.voice, request.language);
    if (chosen == nullptr) {
        return Error{ErrorCode::InvalidArgument,
                     request.voice.empty() ? "there is no voice for language '" + request.language + "'"
                                           : "voice '" + request.voice + "' does not exist or does not speak '" +
                                                 request.language + "'"};
    }
    if (auto created = repository_->create({id, request.language, request.level, std::string(chosen->id)});
        !created) {
        return created.error();
    }
    if (events_) {
        events_->open(id);
    }
    auto submitted =
        pool_.submit(id, [this, id, request](std::stop_token token) { run(id, request, token); });
    if (!submitted) {
        if (events_) {
            events_->forget(id);
        }
        (void)repository_->remove(id);  // never leave a "generating" row nobody will run
        return submitted.error();
    }
    return id;
}

Result<void> LessonService::cancel(const std::string& id) {
    if (auto record = repository_->get(id); !record) {
        return record.error();
    } else if (record->status != storage::LessonStatus::Generating) {
        return Error{ErrorCode::Conflict, "the lesson has already finished"};
    }
    if (!pool_.cancel(id)) {
        return Error{ErrorCode::Conflict, "the lesson has already finished"};
    }
    return ok();
}

Result<int> LessonService::recover() {
    return repository_->fail_interrupted();
}

void LessonService::publish(const std::string& id, std::string type, std::string data,
                            bool terminal) {
    if (events_) {
        events_->publish(id, std::move(type), std::move(data), terminal);
    }
}

// The terminal event is published only if finish() won: a lesson that already
// finished (say, completed just before a late cancel) must not announce twice.
void LessonService::finish_with(const std::string& id, Error error) {
    util::Progress::instance().clear(id);
    if (error.code == ErrorCode::Cancelled && pool_.timed_out(id)) {
        error = Error{ErrorCode::Timeout, "the lesson took longer than 12 minutes and was stopped; check Settings, Recent Google calls"};
    }
    if (error.code == ErrorCode::Cancelled) {
        if (repository_->finish(id, storage::LessonStatus::Cancelled, std::nullopt)) {
            publish(id, "lesson.cancelled", cancelled_event_data(), true);
        }
    } else if (repository_->finish(id, storage::LessonStatus::Failed, error)) {
        publish(id, "lesson.failed",
                failed_event_data(std::string(to_string(error.code)), error.message), true);
    }
}

void LessonService::run(const std::string& id, const LessonRequest& request,
                        std::stop_token token) {
    if (token.stop_requested()) {  // cancelled while waiting in the queue
        finish_with(id, Error{ErrorCode::Cancelled, "cancelled"});
        return;
    }
    util::Progress::instance().set(id, "Writing the lesson with the language model");
    auto generated = engine_.generate(request.notes, {request.language, request.level, request.part_brief}, token);
    if (!generated) {
        finish_with(id, generated.error());
        return;
    }
    const Lesson& lesson = generated->lesson;
    if (auto titled = repository_->set_title(id, lesson.title); !titled) {
        finish_with(id, titled.error());
        return;
    }
    if (!lesson.title.empty()) {
        publish(id, "lesson.title", title_event_data(lesson.title));
    }

    const Grounding grounding(request.notes);  // notes are used here and never stored
    bool voice_usable = tts_ != nullptr;
    std::string audio_note;  // why this lesson has no sound (shown to the learner instead of a bare "text only")
    if (tts_ == nullptr) audio_note = "This server has no voice engine running. Open Settings to see how to switch voices on.";

    // Speech for the next few segments is rendered ahead of time, several at once when the engine allows it
    // (cloud voices), then used strictly in order. A lesson of 8 parts no longer waits for 8 round trips in a row.
    using Clip = Result<audio::AudioClip>;
    const std::size_t window = tts_ ? static_cast<std::size_t>(std::max(1, std::min(tts_->parallelism(), 6))) : 1;
    std::vector<std::future<Clip>> ahead(lesson.segments.size());
    auto request_for = [&](const Segment& segment) {
        providers::TtsRequest speech;
        speech.text = segment.spoken_text;
        speech.language = request.language;
        if (const auto* v = VoiceLibrary::resolve(request.voice, request.language)) {  // the chosen persona
            speech.speaker_id = v->speaker_id;
            speech.engine = std::string(v->engine);
            speech.voice_id = std::string(v->id);
            speech.speed = v->default_speed;
        }
        return speech;
    };
    auto start = [&](std::size_t i) {
        if (!voice_usable || i >= ahead.size() || ahead[i].valid()) return;
        ahead[i] = std::async(std::launch::async, [this, speech = request_for(lesson.segments[i]), token]() {
            return tts_->synthesize(speech, token);
        });
    };
    const auto wait_all = [&]() {  // never leave a worker running past this function
        for (auto& f : ahead) {
            if (f.valid()) f.wait();
        }
    };
    const auto started = std::chrono::steady_clock::now();
    for (std::size_t i = 0; i < lesson.segments.size(); ++i) {
        if (token.stop_requested()) {
            wait_all();
            finish_with(id, Error{ErrorCode::Cancelled, "cancelled"});
            return;
        }
        const Segment& segment = lesson.segments[i];
        storage::StoredSegment stored;
        stored.index = static_cast<int>(i);
        stored.kind = segment.kind;
        stored.display_text = segment.display_text;
        stored.spoken_text = segment.spoken_text;
        stored.grounding = grounding.score(segment.spoken_text);

        if (voice_usable) {
            util::Progress::instance().set(id, "Adding the voice: part " + std::to_string(i + 1) + " of " + std::to_string(lesson.segments.size()));
            for (std::size_t k = 0; k < window; ++k) start(i + k);
            auto clip = ahead[i].get();
            if (!clip && window > 1 && clip.error().code != ErrorCode::Cancelled && !token.stop_requested()) {
                // One part failed while several ran at once (usually a rate limit): try it alone before giving up
                // the voice for the whole lesson.
                clip = tts_->synthesize(request_for(segment), token);
            }
            if (!clip && clip.error().code == ErrorCode::Cancelled) {
                wait_all();
                finish_with(id, clip.error());
                return;
            } else if (!clip) {
                // The voice is missing or failed (no engine, cloud voice refused, rate limit...): the written
                // lesson already cost a model call, so keep it as text and say why there is no sound.
                voice_usable = false;
                audio_note = "Voice unavailable: " + clip.error().message;
                publish(id, "audio.skipped", nlohmann::json{{"reason", clip.error().message}}.dump());
            } else {
                auto wav = audio::encode_wav_pcm16(*clip);
                if (!wav) {
                    wait_all();
                    finish_with(id, wav.error());
                    return;
                }
                auto put = audio_store_->put(*wav, ".wav");
                if (!put) {
                    wait_all();
                    finish_with(id, put.error());
                    return;
                }
                stored.audio_hash = put->hash;
                stored.duration_ms = static_cast<int>(clip->duration_seconds() * 1000.0);
            }
        }
        if (auto added = repository_->add_segment(id, stored); !added) {
            finish_with(id, added.error());
            return;
        }
        publish(id, "segment.ready", segment_event_data(stored));
    }
    wait_all();
    util::Progress::instance().clear(id);
    std::fprintf(stderr, "[lesson %s] voice rendering took %lld ms (%zu parts, %zu at a time)\n", id.c_str(),
                 static_cast<long long>(std::chrono::duration_cast<std::chrono::milliseconds>(
                                            std::chrono::steady_clock::now() - started).count()),
                 lesson.segments.size(), window);
    // A completed lesson can carry a note (reusing the error columns): why it has no sound.
    const std::optional<Error> note = audio_note.empty() ? std::nullopt
                                                          : std::optional<Error>(Error{ErrorCode::ProviderUnavailable, audio_note});
    if (repository_->finish(id, storage::LessonStatus::Completed, note)) {
        publish(id, "lesson.completed",
                completed_event_data(lesson.title, static_cast<int>(lesson.segments.size())), true);
    }
}

}  // namespace podclass::services
