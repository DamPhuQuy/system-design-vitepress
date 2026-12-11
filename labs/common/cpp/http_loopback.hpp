#pragma once

#include <arpa/inet.h>
#include <netdb.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cctype>
#include <cerrno>
#include <cstring>
#include <functional>
#include <map>
#include <sstream>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

namespace lab {

struct HttpRequest {
    std::string method;
    std::string path;
    std::vector<std::pair<std::string, std::string>> headers;
    std::string body;

    std::vector<std::string> header_values(const std::string& name) const {
        std::string target = lower(name);
        std::vector<std::string> out;
        for (const auto& [k, v] : headers) {
            if (lower(k) == target) out.push_back(v);
        }
        return out;
    }

    static std::string lower(std::string s) {
        for (char& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
        return s;
    }
};

struct HttpResponse {
    int status = 200;
    std::string content_type = "application/json";
    std::string body;
    bool close_without_reply = false;
};

struct ClientResult {
    bool disconnected = false;
    std::string transport_error;
    int status = 0;
    std::string body;
};

inline std::string status_text(int code) {
    switch (code) {
        case 200: return "OK";
        case 201: return "Created";
        case 400: return "Bad Request";
        case 403: return "Forbidden";
        case 404: return "Not Found";
        case 409: return "Conflict";
        case 413: return "Payload Too Large";
        case 415: return "Unsupported Media Type";
        case 422: return "Unprocessable Content";
        case 503: return "Service Unavailable";
        default: return "OK";
    }
}

inline void send_all(int fd, const std::string& data) {
    size_t sent = 0;
    while (sent < data.size()) {
        ssize_t n = ::send(fd, data.data() + sent, data.size() - sent, MSG_NOSIGNAL);
        if (n < 0) {
            if (errno == EINTR) continue;
            throw std::runtime_error("send failed");
        }
        sent += static_cast<size_t>(n);
    }
}

class LoopbackServer {
public:
    using Handler = std::function<HttpResponse(const HttpRequest&)>;

    explicit LoopbackServer(Handler handler, int port = 0) : handler_(std::move(handler)) {
        listen_fd_ = ::socket(AF_INET, SOCK_STREAM, 0);
        if (listen_fd_ < 0) throw std::runtime_error("socket failed");
        int yes = 1;
        ::setsockopt(listen_fd_, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));
        sockaddr_in addr{};
        addr.sin_family = AF_INET;
        addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        addr.sin_port = htons(static_cast<uint16_t>(port));
        if (::bind(listen_fd_, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0) {
            ::close(listen_fd_);
            throw std::runtime_error("bind failed");
        }
        socklen_t len = sizeof(addr);
        if (::getsockname(listen_fd_, reinterpret_cast<sockaddr*>(&addr), &len) != 0) {
            ::close(listen_fd_);
            throw std::runtime_error("getsockname failed");
        }
        port_ = ntohs(addr.sin_port);
        if (::listen(listen_fd_, 64) != 0) {
            ::close(listen_fd_);
            throw std::runtime_error("listen failed");
        }
        timeval tv{0, 50000};
        ::setsockopt(listen_fd_, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    }

    ~LoopbackServer() { stop(); }

    int port() const { return port_; }

    void start_background() {
        running_ = true;
        thread_ = std::thread([this]() { serve_loop(); });
    }

    void stop() {
        running_ = false;
        if (listen_fd_ >= 0) {
            ::shutdown(listen_fd_, SHUT_RDWR);
            ::close(listen_fd_);
            listen_fd_ = -1;
        }
        if (thread_.joinable()) thread_.join();
        for (auto& t : workers_) {
            if (t.joinable()) t.join();
        }
        workers_.clear();
    }

private:
    Handler handler_;
    int listen_fd_ = -1;
    int port_ = 0;
    std::atomic<bool> running_{false};
    std::thread thread_;
    std::vector<std::thread> workers_;

    void serve_loop() {
        while (running_) {
            sockaddr_in cli{};
            socklen_t len = sizeof(cli);
            int fd = ::accept(listen_fd_, reinterpret_cast<sockaddr*>(&cli), &len);
            if (fd < 0) {
                if (errno == EAGAIN || errno == EWOULDBLOCK || errno == EINTR) continue;
                break;
            }
            workers_.emplace_back([this, fd]() { handle_client(fd); });
        }
    }

    void handle_client(int fd) {
        timeval tv{4, 0};
        ::setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
        std::string buf;
        char chunk[4096];
        size_t header_end = std::string::npos;
        while (header_end == std::string::npos) {
            ssize_t n = ::recv(fd, chunk, sizeof(chunk), 0);
            if (n <= 0) {
                ::close(fd);
                return;
            }
            buf.append(chunk, static_cast<size_t>(n));
            header_end = buf.find("\r\n\r\n");
            if (buf.size() > 65536) {
                ::close(fd);
                return;
            }
        }
        std::string head = buf.substr(0, header_end);
        std::string rest = buf.substr(header_end + 4);
        std::istringstream iss(head);
        std::string req_line;
        std::getline(iss, req_line);
        if (!req_line.empty() && req_line.back() == '\r') req_line.pop_back();
        std::istringstream rl(req_line);
        HttpRequest req;
        std::string version;
        rl >> req.method >> req.path >> version;

        std::string line;
        while (std::getline(iss, line)) {
            if (!line.empty() && line.back() == '\r') line.pop_back();
            auto colon = line.find(':');
            if (colon != std::string::npos) {
                std::string k = line.substr(0, colon);
                std::string v = line.substr(colon + 1);
                size_t first = v.find_first_not_of(" \t");
                v = (first == std::string::npos) ? "" : v.substr(first);
                req.headers.emplace_back(std::move(k), std::move(v));
            }
        }

        auto cls = req.header_values("Content-Length");
        size_t need_body = 0;
        if (cls.size() == 1) {
            bool digits = !cls[0].empty() && std::all_of(cls[0].begin(), cls[0].end(),
                [](unsigned char c) { return std::isdigit(c); });
            if (digits) {
                size_t parsed = std::stoull(cls[0]);
                if (parsed <= 4096) need_body = parsed;
            }
        }
        while (rest.size() < need_body) {
            ssize_t n = ::recv(fd, chunk, sizeof(chunk), 0);
            if (n <= 0) break;
            rest.append(chunk, static_cast<size_t>(n));
        }
        req.body = rest.substr(0, std::min(rest.size(), need_body));

        HttpResponse resp = handler_(req);
        if (resp.close_without_reply) {
            ::close(fd);
            return;
        }
        std::ostringstream out;
        out << "HTTP/1.1 " << resp.status << " " << status_text(resp.status) << "\r\n"
            << "Content-Type: " << resp.content_type << "\r\n"
            << "Cache-Control: no-store\r\n"
            << "Content-Length: " << resp.body.size() << "\r\n"
            << "Connection: close\r\n\r\n"
            << resp.body;
        try {
            send_all(fd, out.str());
        } catch (...) {
        }
        ::close(fd);
    }
};

inline ClientResult http_request(const std::string& host, int port, const std::string& method,
                                 const std::string& path,
                                 const std::map<std::string, std::string>& headers = {},
                                 const std::string* body = nullptr) {
    ClientResult res;
    addrinfo hints{}, *ai = nullptr;
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    std::string port_str = std::to_string(port);
    if (::getaddrinfo(host.c_str(), port_str.c_str(), &hints, &ai) != 0 || !ai) {
        res.transport_error = "DNSFailure";
        return res;
    }
    int fd = ::socket(ai->ai_family, ai->ai_socktype, ai->ai_protocol);
    if (fd < 0) {
        ::freeaddrinfo(ai);
        res.transport_error = "SocketError";
        return res;
    }
    timeval tv{6, 0};
    ::setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    ::setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
    if (::connect(fd, ai->ai_addr, ai->ai_addrlen) != 0) {
        int e = errno;
        ::close(fd);
        ::freeaddrinfo(ai);
        res.transport_error = (e == ETIMEDOUT) ? "TimeoutError" : "ConnectionRefusedError";
        return res;
    }
    ::freeaddrinfo(ai);

    std::ostringstream req;
    req << method << " " << path << " HTTP/1.1\r\n"
        << "Host: " << host << ":" << port << "\r\n"
        << "Connection: close\r\n";
    for (const auto& [k, v] : headers) {
        req << k << ": " << v << "\r\n";
    }
    if (body != nullptr) {
        req << "Content-Length: " << body->size() << "\r\n";
    }
    req << "\r\n";
    if (body != nullptr) req << *body;

    try {
        send_all(fd, req.str());
    } catch (...) {
        ::close(fd);
        res.transport_error = "ConnectionResetError";
        return res;
    }

    std::string raw;
    char buf[4096];
    while (true) {
        ssize_t n = ::recv(fd, buf, sizeof(buf), 0);
        if (n > 0) {
            raw.append(buf, static_cast<size_t>(n));
        } else if (n == 0) {
            break;
        } else {
            ::close(fd);
            res.transport_error = (errno == EAGAIN || errno == EWOULDBLOCK) ? "TimeoutError" : "ConnectionResetError";
            return res;
        }
    }
    ::close(fd);
    if (raw.empty()) {
        res.disconnected = true;
        res.transport_error = "RemoteDisconnected";
        return res;
    }
    auto end = raw.find("\r\n\r\n");
    if (end == std::string::npos) {
        res.disconnected = true;
        res.transport_error = "RemoteDisconnected";
        return res;
    }
    std::string status_line = raw.substr(0, raw.find("\r\n"));
    std::istringstream sl(status_line);
    std::string proto;
    sl >> proto >> res.status;
    res.body = raw.substr(end + 4);
    return res;
}

}  // namespace lab
