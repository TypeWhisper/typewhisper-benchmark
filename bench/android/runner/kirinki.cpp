// Kirinki-Global's portable .kbin through the authors' C++ library, with the settings of their
// Android SDK. Arguments: model=<.kbin>, profile=app|keyboard, mode=clean|verbatim,
// pin=0 leaves the choice of cores to Android.
#include "runner.h"

#include <kirinki.h>

namespace {

struct Kirinki : Engine {
    kirinki_global_t* handle = nullptr;
    kirinki_mode_t mode;

    Kirinki(const Args& args, int threads) : mode(get(args, "mode", "clean") == "verbatim" ? KIRINKI_MODE_VERBATIM : KIRINKI_MODE_CLEAN) {
        kirinki_config_t config = kirinki_config_default();
        config.profile = get(args, "profile", "app") == "keyboard" ? KIRINKI_PROFILE_KEYBOARD_RESIDENT_5S : KIRINKI_PROFILE_MAIN_APP_15S;
        config.num_threads = threads;
        config.big_core_affinity = get(args, "pin", "1") == "1";
        if (kirinki_global_open(need(args, "model").c_str(), &config, &handle) != KIRINKI_OK) {
            throw std::runtime_error(kirinki_last_error());
        }
    }
    ~Kirinki() override { kirinki_global_destroy(handle); }

    std::string transcribe(const std::vector<float>& samples, const std::string& language) override {
        kirinki_global_options_t options = kirinki_global_options_default();
        options.language = kirinki_language_from_code(language.c_str());
        options.mode = mode;
        kirinki_result_t result{};
        if (kirinki_global_transcribe_f32(handle, samples.data(), samples.size(), &options, &result) != KIRINKI_OK) {
            throw std::runtime_error(kirinki_last_error());
        }
        std::string text = result.text ? result.text : "";
        kirinki_result_free(&result);
        return text;
    }
};

}  // namespace

std::unique_ptr<Engine> load_engine(const Args& args, int threads) { return std::make_unique<Kirinki>(args, threads); }
