// What every engine implements for the phone runner (main.cpp).
#pragma once
#include <map>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

using Args = std::map<std::string, std::string>;

struct Engine {
    virtual ~Engine() = default;
    /** Transcribes 16 kHz mono samples in [-1, 1]; throws std::runtime_error when the engine fails. */
    virtual std::string transcribe(const std::vector<float>& samples, const std::string& language) = 0;
};

/** Loads the model; `args` are the key=value arguments of the command line. */
std::unique_ptr<Engine> load_engine(const Args& args, int threads);

inline std::string need(const Args& args, const std::string& key) {
    auto found = args.find(key);
    if (found == args.end()) throw std::runtime_error("missing argument " + key + "=");
    return found->second;
}

inline std::string get(const Args& args, const std::string& key, const std::string& fallback = "") {
    auto found = args.find(key);
    return found == args.end() ? fallback : found->second;
}
