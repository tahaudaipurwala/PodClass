// podclass-server - the PodClass HTTP backend.
//
//   podclass_server [--host 127.0.0.1] [--port 8080] [--env-file .env] [--data-dir data]
//
// Endpoints: GET /api/v1/health, POST/GET /api/v1/lessons (Task 3). SSE events,
// cancel and audio arrive in Tasks 4-5. Ctrl+C stops the server cleanly.
#include <atomic>
#include <chrono>
#include <csignal>
#include <filesystem>
#include <iostream>
#include <string>
#include <thread>

#include "api/api_gateway.hpp"
#include "api/audio_routes.hpp"
#include "api/share_routes.hpp"
#include "api/quiz_routes.hpp"
#include "services/quiz_service.hpp"
#include "services/share_store.hpp"
#include "api/core_routes.hpp"
#include "api/status_routes.hpp"
#include "api/agent_routes.hpp"
#include "api/viva_routes.hpp"
#include "api/live_routes.hpp"
#include "api/concept_map_routes.hpp"
#include "api/claim_routes.hpp"
#include "services/claim_service.hpp"
#include "services/concept_map_service.hpp"
#include "services/live_service.hpp"
#include "services/viva_service.hpp"
#include "api/review_routes.hpp"
#include "api/auth_routes.hpp"
#include "api/own_voice_routes.hpp"
#include "providers/clone/clone_tts_engine.hpp"
#include "providers/routed_tts_engine.hpp"
#include "services/own_voice_service.hpp"
#include "app/connection_routes.hpp"
#include "app/connection_store.hpp"
#include "providers/switchable_llm_provider.hpp"
#include "util/call_log.hpp"
#include "services/auth_service.hpp"
#include "services/mailer.hpp"
#include "services/review_service.hpp"
#include <ctime>
#include "domain/languages.hpp"
#include "app/agent_toolbox.hpp"
#include "api/lesson_routes.hpp"
#include "api/library_routes.hpp"
#include "api/listening_routes.hpp"
#include "api/podcast_routes.hpp"
#include "api/session_routes.hpp"
#include "api/tutor_routes.hpp"
#include "api/image_routes.hpp"
#include "api/ocr_routes.hpp"
#include "api/stt_routes.hpp"
#include "providers/llm_ocr_engine.hpp"
#include "api/voice_routes.hpp"
#include "storage/image_store.hpp"
#include "app/provider_factory.hpp"
#include "config/build_info.hpp"
#include "config/settings.hpp"
#include "services/lesson_service.hpp"
#include "services/library_service.hpp"
#include "services/podcast_service.hpp"
#include "services/session_service.hpp"
#include "services/tutor_service.hpp"
#include "services/voice_preview.hpp"
#include "storage/audio_store.hpp"
#include "storage/sqlite_lesson_repository.hpp"
#include "transport/http_server.hpp"

namespace {

volatile std::sig_atomic_t g_stop = 0;

extern "C" void on_signal(int /*signal*/) {
    g_stop = 1;
}

}  // namespace

int main(int argc, char** argv) {
    podclass::transport::HttpServerOptions options;
    std::string env_file = ".env";
    std::string data_dir_override;
    for (int i = 1; i < argc; ++i) {
        const std::string arg = argv[i];
        if (arg == "--host" && i + 1 < argc) {
            options.host = argv[++i];
        } else if (arg == "--port" && i + 1 < argc) {
            try {
                options.port = std::stoi(argv[++i]);
            } catch (const std::exception&) {
                options.port = -1;
            }
            if (options.port < 0 || options.port > 65535) {
                std::cerr << "error: --port must be 0..65535\n";
                return 1;
            }
        } else if (arg == "--env-file" && i + 1 < argc) {
            env_file = argv[++i];
        } else if (arg == "--data-dir" && i + 1 < argc) {
            data_dir_override = argv[++i];
        } else {
            std::cerr << "Usage: podclass_server [--host 127.0.0.1] [--port 8080] "
                         "[--env-file .env] [--data-dir data]\n";
            return 1;
        }
    }

    auto dotenv = podclass::config::load_dotenv_file(env_file);
    if (!dotenv) {
        std::cerr << "error: " << dotenv.error().message << '\n';
        return 2;
    }
    auto settings = podclass::config::load_settings(podclass::config::layered(
        podclass::config::process_environment(), std::move(dotenv).value()));
    if (!data_dir_override.empty()) {
        settings.data_dir = data_dir_override;
    }
    if (!settings.cors_invalid.empty()) {
        // Loud, not silent: a typo here would otherwise leave the app blocked with no explanation.
        std::cerr << "error: PODCLASS_CORS_ORIGINS has an entry that is not a plain origin like "
                     "https://localhost (no path, no '*'): "
                  << settings.cors_invalid.front() << '\n';
        return 2;
    }

    const std::filesystem::path data_dir = settings.data_dir;
    std::error_code ec;
    std::filesystem::create_directories(data_dir, ec);
    // The language model is swappable at run time (Settings -> Your own AI). Nothing configured is allowed: the page
    // then says so and lets the person connect one.
    auto http_for_llm = podclass::app::make_http_client(settings);
    auto connection_store = std::make_shared<podclass::app::ConnectionStore>(data_dir, settings.secret_key);
    auto switchable = std::make_shared<podclass::providers::SwitchableLlmProvider>();
    podclass::app::ConnectionDeps connection_deps{settings, http_for_llm, connection_store, switchable, {}};
    struct Chain { std::shared_ptr<podclass::providers::ILLMProvider> provider; std::string description; } chain;
    chain.provider = switchable;
    chain.description = podclass::app::apply_connection(connection_deps);
    if (!switchable->connected()) {
        chain.description = "NOT CONNECTED yet";
        std::cerr << "warning: no AI is connected. Put GEMINI_API_KEY in backend/.env (free key: https://aistudio.google.com/apikey) "
                     "or open Settings -> Your own AI in the app.\n";
    }
    auto repository =
        podclass::storage::SqliteLessonRepository::open({data_dir / "podclass.db", {}});
    if (!repository) {
        std::cerr << "error: " << repository.error().message << '\n';
        return 2;
    }
    std::shared_ptr<podclass::storage::SqliteLessonRepository> sqlite = std::move(repository).value();
    std::shared_ptr<podclass::storage::ILessonRepository> lessons = sqlite;
    std::shared_ptr<podclass::storage::ITutorRepository> tutor_store = sqlite;
    auto audio_store = std::make_shared<podclass::storage::AudioStore>(data_dir / "audio");

    std::shared_ptr<podclass::providers::ITTSEngine> voice;
    if (!settings.tts_model_dir.empty() || !settings.voice_packs_dir.empty() ||
        (settings.cloud_voice && !settings.gemini_api_key.empty())) {
        auto tts = podclass::app::make_tts(settings, podclass::app::make_http_client(settings));
        if (!tts) {
            std::cerr << "warning: no voice: " << tts.error().message << " (lessons will be text only)\n";
        } else {
            voice = std::move(tts).value();
        }
    }
    std::shared_ptr<podclass::providers::ISTTEngine> listener;
    if (!settings.stt_model_dir.empty() || (settings.cloud_voice && !settings.gemini_api_key.empty())) {
        auto stt = podclass::app::make_stt(settings, podclass::app::make_http_client(settings));
        if (!stt) {
            std::cerr << "warning: speech-to-text is off: " << stt.error().message << '\n';
        } else {
            listener = std::move(stt).value();
        }
        int heard = 0;
        if (listener) {
            for (const auto& l : podclass::Languages::all()) heard += listener->can_hear(std::string(l.code)) ? 1 : 0;
            std::cout << "Listening: speech-to-text on (" << listener->name() << ", " << heard << " language(s)).\n";
        }
    }
    // Own voices (Settings -> My voice). The add-on is optional; saved voices are listed either way.
    std::shared_ptr<podclass::providers::clone::CloneTtsEngine> clone;
    auto own_voices = std::make_shared<podclass::services::OwnVoiceService>(
        sqlite, data_dir / "own_voices", listener,
        [&clone](const std::string& language) { return clone != nullptr && clone->can_clone(std::string(podclass::VoiceLibrary::speech_language(language))); },
        [] { return static_cast<std::int64_t>(std::time(nullptr)); });
    if (!settings.clone_url.empty()) {
        clone = std::make_shared<podclass::providers::clone::CloneTtsEngine>(
            podclass::providers::clone::CloneConfig{settings.clone_url, std::chrono::seconds(600)}, podclass::app::make_http_client(settings),
            [own_voices](const std::string& id) { return own_voices->reference(id); });
        std::vector<std::shared_ptr<podclass::providers::ITTSEngine>> engines{clone};
        if (voice) engines.push_back(voice);
        voice = std::make_shared<podclass::providers::RoutedTtsEngine>(std::move(engines));
        std::cout << "Own voices: add-on at " << settings.clone_url << " (starts when the add-on is running)\n";
    }
    own_voices->restore();
    auto hub = std::make_shared<podclass::services::EventHub>();
    auto service = std::make_shared<podclass::services::LessonService>(
        lessons, audio_store, chain.provider, voice, podclass::services::LessonServiceOptions{},
        hub);
    if (const auto recovered = service->recover(); recovered && *recovered > 0) {
        std::cout << "Marked " << *recovered
                  << " unfinished lesson(s) from the last run as failed.\n";
    }

    auto tutor = std::make_shared<podclass::services::TutorService>(lessons, tutor_store, audio_store,
                                                                    chain.provider, voice);
    if (const auto repaired = tutor->recover(); repaired && *repaired > 0) {
        std::cout << "Repaired " << *repaired << " tutor session(s) left waiting for an answer.\n";
    }

    podclass::api::Router router;
    podclass::api::register_core_routes(router);
    podclass::api::StatusInfo status;
    {
        status.gemini_model = settings.gemini_model;
        status.gemini_key_set = !settings.gemini_api_key.empty();
        status.gemini_key_length = static_cast<int>(settings.gemini_api_key.size());
        status.gemini_key_kind = settings.gemini_api_key.starts_with("AQ.") ? "AQ" : settings.gemini_api_key.starts_with("AIza") ? "AIza" : "other";
        status.groq_key_set = !settings.groq_api_key.empty();
        status.llm_timeout_seconds = settings.llm_timeout_seconds;
        if (status.gemini_key_set) status.llm_providers.push_back("gemini");
        if (!settings.anthropic_api_key.empty()) status.llm_providers.push_back("claude");
        if (!settings.openai_api_key.empty()) status.llm_providers.push_back("openai");
        if (status.groq_key_set) status.llm_providers.push_back("groq");
        if (!settings.local_llm_url.empty()) status.llm_providers.push_back("local");
        status.speech_on = voice != nullptr;
        status.cloud_voice = settings.cloud_voice && !settings.gemini_api_key.empty();
        status.hindi_speech = voice != nullptr && voice->can_speak("hi");
        for (const auto& l : podclass::Languages::all()) {
            if (voice != nullptr && voice->can_speak(std::string(l.code))) status.spoken_languages.emplace_back(l.code);
            if (listener != nullptr && listener->can_hear(std::string(l.code))) status.heard_languages.emplace_back(l.code);
        }
        status.listening_on = listener != nullptr;
        status.hindi_listening = listener != nullptr && listener->can_hear("hi");
        status.photo_reading = switchable->supports_images();
        podclass::api::register_status_routes(router, status, chain.provider);
        podclass::api::register_diagnose_routes(router, {chain.provider, podclass::app::make_http_client(settings), voice,
                                                         settings.gemini_api_key, settings.gemini_base_url});
    }
    podclass::api::register_lesson_routes(router, service, lessons, hub);
    podclass::api::register_tutor_routes(router, tutor);
    std::shared_ptr<podclass::storage::IPodcastRepository> podcast_store = sqlite;
    auto podcasts = std::make_shared<podclass::services::PodcastService>(podcast_store, chain.provider,
                                                                         podclass::services::PodcastServiceOptions{},
                                                                         podclass::services::PodcastRenderDeps{voice, audio_store, hub});
    if (const auto stale = podcasts->recover(); stale && *stale > 0) {
        std::cout << "Marked " << *stale << " unfinished podcast(s) from the last run as failed.\n";
    }
    podclass::api::register_podcast_routes(router, podcasts, podcast_store, hub);
    auto review = std::make_shared<podclass::services::ReviewService>(
        sqlite, [] { return static_cast<std::int64_t>(std::time(nullptr)); });
    podclass::api::register_review_routes(router, review, [service](const std::string& notes, const std::string& brief) {
        podclass::services::LessonRequest request;
        request.notes = notes;
        request.part_brief = brief;
        return service->start(request);
    });
    podclass::services::AuthOptions auth_options;
    auth_options.invite_code = settings.invite_code;
    auth_options.open_registration = settings.open_signup;
    auth_options.max_users = settings.max_users;
    auth_options.public_url = settings.public_url;
    std::shared_ptr<podclass::services::IMailer> mailer;
    if (!settings.brevo_api_key.empty() && !settings.mail_from.empty()) {
        mailer = std::make_shared<podclass::services::BrevoMailer>(
            podclass::app::make_http_client(settings),
            podclass::services::BrevoConfig{settings.brevo_api_key, settings.mail_from, settings.mail_from_name});
        std::cout << "Email: password-reset links are sent through Brevo from " << settings.mail_from << "\n";
    } else {
        mailer = std::make_shared<podclass::services::ConsoleMailer>();
        std::cout << "Email: no mail service set (BREVO_API_KEY + PODCLASS_MAIL_FROM), so reset links are printed in this window\n";
    }
    if (settings.open_signup) std::cout << "Sign-up is OPEN: anyone who can reach this server may create an account\n";
    auto auth = std::make_shared<podclass::services::AuthService>(
        sqlite, [] { return static_cast<std::int64_t>(std::time(nullptr)); }, auth_options, mailer);
    podclass::api::register_auth_routes(router, auth, {settings.auth_required, settings.cookie_secure});
    connection_deps.username_of = [sqlite](const std::string& id) {
        const auto found = sqlite->find_user_by_id(id);
        return found && found->has_value() ? (*found)->username : std::string{};
    };
    podclass::app::register_connection_routes(router, connection_deps);
    auto agent = std::make_shared<podclass::services::AgentService>(
        chain.provider, podclass::app::make_agent_toolbox(status, lessons, service, podcasts));
    podclass::api::register_agent_routes(router, agent);
    auto viva = std::make_shared<podclass::services::VivaService>(lessons, chain.provider);
    podclass::api::register_viva_routes(router, viva);
    podclass::api::register_quiz_routes(router, std::make_shared<podclass::services::QuizService>(lessons, chain.provider));
    auto live = std::make_shared<podclass::services::LiveService>(chain.provider, voice, audio_store);
    podclass::api::register_live_routes(router, live);
    auto concept_maps = std::make_shared<podclass::services::ConceptMapService>(lessons, chain.provider);
    podclass::api::register_concept_map_routes(router, concept_maps);
    podclass::api::register_share_routes(router, std::make_shared<podclass::services::ShareStore>(data_dir / "shares.json"), lessons, audio_store);
    podclass::api::register_claim_routes(router, std::make_shared<podclass::services::ClaimService>(chain.provider));
    std::shared_ptr<podclass::storage::ISessionRepository> session_store = sqlite;
    auto sessions = std::make_shared<podclass::services::SessionService>(session_store, lessons, service, chain.provider);
    if (const auto stale = sessions->recover(); stale && *stale > 0) {
        std::cout << "Marked " << *stale << " unfinished long session(s) from the last run as failed (they can be resumed).\n";
    }
    podclass::api::register_session_routes(router, sessions, session_store);
    std::shared_ptr<podclass::storage::IListeningRepository> listening_store = sqlite;
    podclass::api::register_listening_routes(router, listening_store, sessions);
    auto library = std::make_shared<podclass::services::LibraryService>(lessons, tutor_store, podcast_store, session_store,
                                                                        sqlite, audio_store);
    podclass::api::register_library_routes(router, library);
    std::shared_ptr<podclass::services::VoicePreviewService> previews;
    if (voice != nullptr) {
        previews = std::make_shared<podclass::services::VoicePreviewService>(voice, audio_store);
    }
    podclass::api::register_voice_routes(
        router,
        [voice](const std::string& language) { return voice != nullptr && voice->can_speak(language); }, previews,
        [voice](const std::string& engine) { return voice != nullptr && voice->has_engine(engine); }, own_voices, clone);
    podclass::api::register_own_voice_routes(router, own_voices, clone);
    if (voice != nullptr) {
        std::string spoken;
        int count = 0;
        for (const auto& l : podclass::Languages::all()) {
            if (voice->can_speak(std::string(l.code))) {
                spoken += (spoken.empty() ? "" : ", ") + std::string(l.code);
                ++count;
            }
        }
        std::cout << "Speech: " << count << " language(s) can be spoken: " << (spoken.empty() ? "(none)" : spoken)
                  << ".\n";
        if (!voice->can_speak("hi")) std::cout << "  (espeak-ng not found: only English can be spoken; install it for the other languages)\n";
    }
    podclass::api::register_audio_routes(router, audio_store);
    auto image_store = std::make_shared<podclass::storage::ImageStore>(data_dir / "images");
    podclass::api::register_image_routes(router, image_store);
    std::shared_ptr<podclass::providers::IOCREngine> ocr;
    if (switchable->supports_images()) ocr = std::make_shared<podclass::providers::LlmOcrEngine>(chain.provider);
    podclass::api::register_ocr_routes(router, image_store, ocr);
    podclass::api::register_stt_routes(router, listener);
    podclass::util::CallLog::instance().persist_to(data_dir / "usage_today.json");
    podclass::api::GatewayOptions gateway_options;
    gateway_options.cors_origins = settings.cors_origins;
    if (settings.auth_required) {
        gateway_options.guard = podclass::api::make_auth_guard(auth);
        gateway_options.identify = podclass::api::make_identify(auth);
        gateway_options.ownership = sqlite;
        std::cout << "Sign-in is REQUIRED (PODCLASS_AUTH=required).\n";
    }
    auto gateway = std::make_shared<podclass::api::ApiGateway>(std::move(router), gateway_options);
    podclass::transport::HttpServer server(gateway, options);
    const auto port = server.start();
    if (!port) {
        std::cerr << "error: " << port.error().message << '\n';
        return 2;
    }

    std::signal(SIGINT, on_signal);
    std::signal(SIGTERM, on_signal);
    std::cout << podclass::build_summary() << '\n'
              << "LLM: " << chain.description << " | voice: "
              << (voice ? std::string(voice->name()) : "none (lessons are text only)")
              << " | data: " << data_dir.string() << '\n'
              << "Listening on http://" << options.host << ':' << *port << "/api/v1/health\n";
    if (options.host != "127.0.0.1" && options.host != "localhost") {
        std::cout << "warning: listening beyond this computer; there is no login yet (ADR 0006).\n";
    }
    std::cout << "Press Ctrl+C to stop." << std::endl;  // flush: logs may be piped to a file
    while (g_stop == 0) {
        std::this_thread::sleep_for(std::chrono::milliseconds(100));
    }
    std::cout << "Stopping...\n";
    server.stop();        // no new requests
    sessions->shutdown();  // stops long sessions first: they call into the lesson service
    service->shutdown();   // cancels running lessons and joins the workers
    tutor->shutdown();     // cancels running answers
    podcasts->shutdown(); // cancels running scripts
    return 0;
}
