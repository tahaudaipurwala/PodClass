#include "services/lesson_json.hpp"

#include "domain/voice.hpp"

namespace podclass::services {

using nlohmann::json;

json segment_to_json(const storage::StoredSegment& s) {
    return {{"index", s.index},
            {"kind", std::string(to_string(s.kind))},
            {"display_text", s.display_text},
            {"spoken_text", s.spoken_text},
            {"audio_url",
             s.audio_hash.empty() ? json(nullptr) : json("/api/v1/audio/" + s.audio_hash + ".wav")},
            {"duration_ms", s.duration_ms},
            {"grounding", s.grounding < 0 ? json(nullptr) : json(s.grounding)}};
}

json lesson_to_json(const storage::LessonRecord& r) {
    json segments = json::array();
    for (const auto& s : r.segments) {
        segments.push_back(segment_to_json(s));
    }
    json error = nullptr;
    if (r.status == storage::LessonStatus::Failed) {
        error = {{"code", r.error_code}, {"message", r.error_message}};
    }
    // A completed lesson keeps its reason for having no sound in the same columns (see LessonService::run).
    json audio_note = nullptr;
    if (r.status == storage::LessonStatus::Completed && !r.error_message.empty()) audio_note = r.error_message;
    return {{"id", r.id},
            {"audio_note", audio_note},
            {"status", std::string(storage::to_string(r.status))},
            {"title", r.title},
            {"language", r.language},
            {"level", r.level},
            {"voice", r.voice.empty() ? (VoiceLibrary::default_for(r.language) != nullptr
                                             ? std::string(VoiceLibrary::default_for(r.language)->id)
                                             : std::string())
                                      : r.voice},
            {"error", error},
            {"created_at", r.created_at},
            {"updated_at", r.updated_at},
            {"segments", segments}};
}

}  // namespace podclass::services
