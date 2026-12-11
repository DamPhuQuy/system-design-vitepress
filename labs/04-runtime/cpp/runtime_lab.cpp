#include <atomic>
#include <barrier>
#include <chrono>
#include <iostream>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

struct Snapshot {
    int version;
    std::string title;
};

static void run_forced_race(bool per_caller_lock) {
    std::atomic<int> remaining{1};
    std::atomic<int> accepted{0};
    std::barrier both_read(2);
    std::vector<std::thread> callers;
    for (int i = 0; i < 2; ++i) {
        callers.emplace_back([&]() {
            std::mutex caller_lock;
            std::lock_guard<std::mutex> lk(caller_lock);
            int observed = remaining.load(std::memory_order_acquire);
            both_read.arrive_and_wait();
            if (observed > 0) {
                remaining.store(observed - 1, std::memory_order_release);
                accepted.fetch_add(1, std::memory_order_relaxed);
            }
        });
    }
    for (auto& t : callers) t.join();
    const char* label = per_caller_lock ? "per-caller-lock negative control" : "atomic check-then-act";
    std::cout << label << ": accepted=" << accepted.load() << " remaining=" << remaining.load() << "\n";
    if (accepted.load() != 2 || remaining.load() != 0) {
        throw std::runtime_error("forced interleaving did not reproduce the expected outcome");
    }
}

static void run_shared_lock() {
    int remaining = 1;
    int accepted = 0;
    std::mutex shared_lock;
    std::vector<std::thread> callers;
    for (int i = 0; i < 2; ++i) {
        callers.emplace_back([&]() {
            std::lock_guard<std::mutex> lk(shared_lock);
            if (remaining > 0) {
                --remaining;
                ++accepted;
            }
        });
    }
    for (auto& t : callers) t.join();
    std::cout << "shared-lock control: accepted=" << accepted << " remaining=" << remaining << "\n";
    if (accepted != 1 || remaining != 0) {
        throw std::runtime_error("shared lock failed to protect the invariant");
    }
}

static void run_publication() {
    std::atomic<Snapshot*> published{nullptr};
    std::exception_ptr failure = nullptr;
    std::thread reader([&]() {
        try {
            auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(2);
            Snapshot* val = nullptr;
            while ((val = published.load(std::memory_order_acquire)) == nullptr) {
                if (std::chrono::steady_clock::now() > deadline) {
                    throw std::runtime_error("publication deadline expired");
                }
                std::this_thread::yield();
            }
            if (val->version != 8 || val->title != "ready") {
                throw std::runtime_error("incomplete snapshot");
            }
            std::cout << "atomic-reference publication: version=" << val->version
                      << " title=" << val->title << "\n";
        } catch (...) {
            failure = std::current_exception();
        }
    });
    auto snap = std::make_unique<Snapshot>(Snapshot{8, "ready"});
    published.store(snap.get(), std::memory_order_release);
    reader.join();
    if (failure) std::rethrow_exception(failure);
}

int main() {
    run_forced_race(false);
    run_forced_race(true);
    run_shared_lock();
    run_publication();
    return 0;
}
