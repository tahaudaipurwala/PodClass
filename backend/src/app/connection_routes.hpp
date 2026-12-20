// connection_routes.hpp - Settings -> "Your own AI": connect a Gemini key, an OpenAI-style service or a local model.
//
//   GET    /api/v1/connection        what is connected (never the key: only whether one is set)
//   PUT    /api/v1/connection        save {kind, base_url, model, api_key?} and switch to it at once
//   DELETE /api/v1/connection        disconnect (the server's own keys, if any, keep working)
//   POST   /api/v1/connection/test   one tiny real call with the saved or the typed settings
//
// With sign-in on, only the account named in PODCLASS_ADMIN_USER may change it (the address could point anywhere).
#pragma once

#include <functional>
#include <memory>
#include <string>

#include "api/router.hpp"
#include "app/connection_store.hpp"
#include "config/settings.hpp"
#include "providers/switchable_llm_provider.hpp"

namespace podclass::app {

struct ConnectionDeps {
    config::Settings settings;
    std::shared_ptr<providers::IHttpClient> http;
    std::shared_ptr<ConnectionStore> store;
    std::shared_ptr<providers::SwitchableLlmProvider> llm;
    std::function<std::string(const std::string& user_id)> username_of;  // only used when sign-in is on
};

void register_connection_routes(api::Router& router, ConnectionDeps deps);

// Applies the saved connection (if any) to the switchable provider. Returns the description for the start-up banner.
std::string apply_connection(const ConnectionDeps& deps);

}  // namespace podclass::app
