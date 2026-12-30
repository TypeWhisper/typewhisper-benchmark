// Phone runner: loads one model and transcribes the clips of a plan, one JSON line per step.
//
//   <runner> <plan.tsv> <threads> [key=value ...]
//
// Plan lines are `<tag>\t<language>\t<WAV file>` (16 kHz mono 16-bit PCM; "auto" detects the
// language). `cold=<file>,<file>` drops these model files from the page cache before loading, so
// the load reads them from flash like the first dictation after a while.
//
// Output: {"event":"load",...}, then {"event":"clip",...} per line, then {"event":"end",...}.
// "ms" is wall-clock time of the engine call without reading the WAV, "cpuMs" the CPU time of all
// threads in it. Memory comes from /proc/self/statm, sampled every 20 ms: "anon" is what the
// process cannot give back (heap), "rss" also counts the model files mapped into memory.
//
// The iPhone app (bench/ios) runs the same code. There "anon" is phys_footprint, the number iOS
// ends an app for, its peak is the one the kernel keeps, "baseMb" is the app before loading, and
// "thermal" the system's thermal state (0 nominal to 3 critical) and "peakMb" the peak so far.
// relief=1 returns freed heap to iOS after every clip.
#include "runner.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fcntl.h>
#include <fstream>
#include <iterator>
#include <sstream>
#include <sys/resource.h>
#include <thread>
#include <unistd.h>
#ifdef __APPLE__
#include <filesystem>
#include <mach/mach.h>
#include <malloc/malloc.h>
#include <sys/mman.h>
#include <sys/stat.h>
extern "C" int thermal_state();
#endif

namespace {

using Clock = std::chrono::steady_clock;

double ms_since(Clock::time_point start) {
    return std::chrono::duration<double, std::milli>(Clock::now() - start).count();
}

double cpu_ms() {
    rusage usage{};
    getrusage(RUSAGE_SELF, &usage);
    auto ms = [](const timeval& t) { return t.tv_sec * 1000.0 + t.tv_usec / 1000.0; };
    return ms(usage.ru_utime) + ms(usage.ru_stime);
}

struct Memory {
    double rss = 0, anon = 0, peak_anon = 0;
};

#ifdef __APPLE__
Memory memory_now() {
    task_vm_info_data_t info{};
    mach_msg_type_number_t count = TASK_VM_INFO_COUNT;
    if (task_info(mach_task_self(), TASK_VM_INFO, reinterpret_cast<task_info_t>(&info), &count) != KERN_SUCCESS) return {};
    const double mb = 1024.0 * 1024.0;
    return {info.resident_size / mb, info.phys_footprint / mb, info.ledger_phys_footprint_peak / mb};
}
#else
Memory memory_now() {
    long total = 0, resident = 0, shared = 0;
    if (FILE* file = std::fopen("/proc/self/statm", "r")) {
        if (std::fscanf(file, "%ld %ld %ld", &total, &resident, &shared) != 3) resident = shared = 0;
        std::fclose(file);
    }
    const double page = static_cast<double>(sysconf(_SC_PAGESIZE)) / (1024.0 * 1024.0);
    return {resident * page, (resident - shared) * page};
}
#endif

/** Follows the process's memory in the background and keeps the peaks. */
class MemoryPeak {
public:
    MemoryPeak() : thread_([this] {
        while (!stop_) {
            const Memory now = memory_now();
            if (now.rss > rss_) rss_ = now.rss;
            if (std::max(now.anon, now.peak_anon) > anon_) anon_ = std::max(now.anon, now.peak_anon);
            std::this_thread::sleep_for(std::chrono::milliseconds(20));
        }
    }) {}
    ~MemoryPeak() {
        stop_ = true;
        thread_.join();
    }
    double rss() const { return rss_; }
    double anon() const { return anon_; }

private:
    std::atomic<bool> stop_{false};
    std::atomic<double> rss_{0}, anon_{0};
    std::thread thread_;
};

std::string json(const std::string& text) {
    std::string out = "\"";
    for (unsigned char c : text) {
        if (c == '"' || c == '\\') {
            out += '\\';
            out += static_cast<char>(c);
        } else if (c < 0x20) {
            char escaped[8];
            std::snprintf(escaped, sizeof escaped, "\\u%04x", c);
            out += escaped;
        } else {
            out += static_cast<char>(c);
        }
    }
    return out + "\"";
}

std::vector<float> read_wav(const std::string& path) {
    std::ifstream file(path, std::ios::binary);
    std::vector<char> bytes((std::istreambuf_iterator<char>(file)), {});
    auto u32 = [&](size_t at) { uint32_t v; std::memcpy(&v, &bytes[at], 4); return v; };
    auto u16 = [&](size_t at) { uint16_t v; std::memcpy(&v, &bytes[at], 2); return v; };
    if (bytes.size() < 44 || std::memcmp(&bytes[0], "RIFF", 4) || std::memcmp(&bytes[8], "WAVE", 4)) {
        throw std::runtime_error("not a WAV file: " + path);
    }
    bool supported = false;
    for (size_t at = 12; at + 8 <= bytes.size();) {
        const size_t size = u32(at + 4), body = at + 8, end = std::min(bytes.size(), body + size);
        if (!std::memcmp(&bytes[at], "fmt ", 4) && end - body >= 16) {
            supported = u16(body) == 1 && u16(body + 2) == 1 && u32(body + 4) == 16000 && u16(body + 14) == 16;
        } else if (!std::memcmp(&bytes[at], "data", 4)) {
            if (!supported) break;
            std::vector<float> samples((end - body) / 2);
            for (size_t i = 0; i < samples.size(); i++) samples[i] = static_cast<int16_t>(u16(body + 2 * i)) / 32768.0f;
            return samples;
        }
        at = body + size + size % 2;
    }
    throw std::runtime_error("expected 16 kHz mono 16-bit PCM: " + path);
}

#ifdef __APPLE__
void drop_file(const std::string& path) {
    const int fd = open(path.c_str(), O_RDONLY);
    struct stat info{};
    if (fd < 0 || fstat(fd, &info) != 0) throw std::runtime_error("cannot open " + path);
    if (info.st_size > 0) {
        void* pages = mmap(nullptr, info.st_size, PROT_READ, MAP_SHARED, fd, 0);
        if (pages == MAP_FAILED) throw std::runtime_error("cannot map " + path);
        msync(pages, info.st_size, MS_INVALIDATE);
        munmap(pages, info.st_size);
    }
    close(fd);
}

/** Files or folders; Core ML models are folders. */
void drop_from_cache(const std::string& files) {
    std::stringstream list(files);
    for (std::string path; std::getline(list, path, ',');) {
        if (!std::filesystem::is_directory(path)) {
            drop_file(path);
            continue;
        }
        for (const auto& entry : std::filesystem::recursive_directory_iterator(path)) {
            if (entry.is_regular_file()) drop_file(entry.path().string());
        }
    }
}
#else
void drop_from_cache(const std::string& files) {
    std::stringstream list(files);
    for (std::string path; std::getline(list, path, ',');) {
        const int fd = open(path.c_str(), O_RDONLY);
        if (fd < 0) throw std::runtime_error("cannot open " + path);
        // Pages of a freshly pushed file that are not on flash yet would stay in memory.
        if (fsync(fd) != 0) throw std::runtime_error("cannot write out " + path);
        posix_fadvise(fd, 0, 0, POSIX_FADV_DONTNEED);
        close(fd);
    }
}
#endif

/** Fields only the iPhone reports, for the end of an event. */
std::string platform_fields() {
#ifdef __APPLE__
    return ",\"thermal\":" + std::to_string(thermal_state()) + ",\"peakMb\":" + std::to_string(memory_now().peak_anon);
#else
    return "";
#endif
}

struct Step {
    std::string tag, language, file;
};

int run(int argc, char** argv) {
    if (argc < 3) {
        std::fprintf(stderr, "usage: %s <plan.tsv> <threads> [key=value ...]\n", argv[0]);
        return 2;
    }
    const int threads = std::atoi(argv[2]);
    Args args;
    for (int i = 3; i < argc; i++) {
        const std::string arg = argv[i];
        const size_t equals = arg.find('=');
        if (equals == std::string::npos) throw std::runtime_error("expected key=value, got " + arg);
        args[arg.substr(0, equals)] = arg.substr(equals + 1);
    }
    std::vector<Step> steps;
    std::ifstream plan(argv[1]);
    for (std::string line; std::getline(plan, line);) {
        std::stringstream fields(line);
        Step step;
        if (std::getline(fields, step.tag, '\t') && std::getline(fields, step.language, '\t') && std::getline(fields, step.file)) {
            steps.push_back(step);
        }
    }
    if (steps.empty()) throw std::runtime_error("empty plan");
    if (args.count("cold")) drop_from_cache(args["cold"]);

    const Memory base = memory_now();
    MemoryPeak peak;
    const double cpu_before = cpu_ms();
    const auto start = Clock::now();
    auto engine = load_engine(args, threads);
    const double load_ms = ms_since(start);
    const Memory loaded = memory_now();
    std::printf("{\"event\":\"load\",\"ms\":%.1f,\"cpuMs\":%.1f,\"rssMb\":%.1f,\"anonMb\":%.1f,\"baseMb\":%.1f%s}\n", load_ms,
                cpu_ms() - cpu_before, loaded.rss, loaded.anon, base.anon, platform_fields().c_str());
    std::fflush(stdout);

    for (const Step& step : steps) {
        const std::vector<float> samples = read_wav(step.file);
        const double cpu = cpu_ms();
        const auto begin = Clock::now();
        const std::string text = engine->transcribe(samples, step.language);
        const double ms = ms_since(begin), used = cpu_ms() - cpu;
        const Memory now = memory_now();
        std::printf("{\"event\":\"clip\",\"tag\":%s,\"file\":%s,\"language\":%s,\"audioSeconds\":%.3f,\"ms\":%.1f,"
                    "\"cpuMs\":%.1f,\"atMs\":%.0f,\"rssMb\":%.1f,\"anonMb\":%.1f,\"text\":%s%s}\n",
                    json(step.tag).c_str(), json(step.file).c_str(), json(step.language).c_str(), samples.size() / 16000.0, ms,
                    used, ms_since(start), now.rss, now.anon, json(text).c_str(), platform_fields().c_str());
        std::fflush(stdout);
#ifdef __APPLE__
        // Hands freed heap pages back to iOS between dictations, as a keyboard would have to.
        if (get(args, "relief") == "1") {
            malloc_zone_pressure_relief(nullptr, 0);
            std::printf("{\"event\":\"relief\",\"anonMb\":%.1f}\n", memory_now().anon);
        }
#endif
    }
    std::printf("{\"event\":\"end\",\"peakRssMb\":%.1f,\"peakAnonMb\":%.1f}\n", peak.rss(), peak.anon());
    return 0;
}

}  // namespace

int main(int argc, char** argv) {
    try {
        return run(argc, argv);
    } catch (const std::exception& error) {
        std::printf("{\"event\":\"error\",\"message\":%s}\n", json(error.what()).c_str());
        return 1;
    }
}
