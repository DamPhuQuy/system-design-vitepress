#pragma once

#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <iomanip>
#include <map>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <variant>
#include <vector>

namespace lab {

struct JsonVal;
using JsonArray = std::vector<JsonVal>;
using JsonObject = std::map<std::string, JsonVal>;

struct JsonVal {
    using Storage = std::variant<std::nullptr_t, bool, int64_t, double, std::string, JsonArray, JsonObject>;
    Storage data;

    JsonVal() : data(nullptr) {}
    JsonVal(std::nullptr_t) : data(nullptr) {}
    JsonVal(bool b) : data(b) {}
    JsonVal(int i) : data(static_cast<int64_t>(i)) {}
    JsonVal(int64_t i) : data(i) {}
    JsonVal(double d) : data(d) {}
    JsonVal(const char* s) : data(std::string(s)) {}
    JsonVal(std::string s) : data(std::move(s)) {}
    JsonVal(JsonArray a) : data(std::move(a)) {}
    JsonVal(JsonObject o) : data(std::move(o)) {}

    bool is_null() const { return std::holds_alternative<std::nullptr_t>(data); }
    bool is_bool() const { return std::holds_alternative<bool>(data); }
    bool is_int() const { return std::holds_alternative<int64_t>(data); }
    bool is_double() const { return std::holds_alternative<double>(data); }
    bool is_number() const { return is_int() || is_double(); }
    bool is_str() const { return std::holds_alternative<std::string>(data); }
    bool is_array() const { return std::holds_alternative<JsonArray>(data); }
    bool is_object() const { return std::holds_alternative<JsonObject>(data); }

    bool as_bool() const { return std::get<bool>(data); }
    int64_t as_int() const { return std::get<int64_t>(data); }
    double as_double() const {
        if (is_double()) return std::get<double>(data);
        return static_cast<double>(std::get<int64_t>(data));
    }
    const std::string& as_str() const { return std::get<std::string>(data); }
    const JsonArray& as_array() const { return std::get<JsonArray>(data); }
    JsonArray& as_array() { return std::get<JsonArray>(data); }
    const JsonObject& as_object() const { return std::get<JsonObject>(data); }
    JsonObject& as_object() { return std::get<JsonObject>(data); }

    bool operator==(const JsonVal& o) const = default;

    static std::string escape_str(std::string_view s) {
        std::string out = "\"";
        for (unsigned char c : s) {
            switch (c) {
                case '"': out += "\\\""; break;
                case '\\': out += "\\\\"; break;
                case '\b': out += "\\b"; break;
                case '\f': out += "\\f"; break;
                case '\n': out += "\\n"; break;
                case '\r': out += "\\r"; break;
                case '\t': out += "\\t"; break;
                default:
                    if (c < 0x20) {
                        char buf[8];
                        std::snprintf(buf, sizeof(buf), "\\u%04x", c);
                        out += buf;
                    } else {
                        out += static_cast<char>(c);
                    }
            }
        }
        out += '"';
        return out;
    }

    std::string dump(int indent = -1, int depth = 0) const {
        if (is_null()) return "null";
        if (is_bool()) return as_bool() ? "true" : "false";
        if (is_int()) return std::to_string(as_int());
        if (is_double()) {
            double v = std::get<double>(data);
            if (!std::isfinite(v)) throw std::runtime_error("non-finite JSON double");
            std::ostringstream oss;
            oss << std::setprecision(15) << v;
            std::string s = oss.str();
            if (s.find('.') == std::string::npos && s.find('e') == std::string::npos && s.find('E') == std::string::npos) {
                s += ".0";
            }
            return s;
        }
        if (is_str()) return escape_str(as_str());
        if (is_array()) {
            const auto& arr = as_array();
            if (arr.empty()) return "[]";
            std::string out = "[";
            for (size_t i = 0; i < arr.size(); ++i) {
                if (i > 0) out += ",";
                if (indent >= 0) out += "\n" + std::string((depth + 1) * indent, ' ');
                out += arr[i].dump(indent, depth + 1);
            }
            if (indent >= 0) out += "\n" + std::string(depth * indent, ' ');
            out += "]";
            return out;
        }
        const auto& obj = as_object();
        if (obj.empty()) return "{}";
        std::string out = "{";
        bool first = true;
        for (const auto& [k, v] : obj) {
            if (!first) out += ",";
            first = false;
            if (indent >= 0) out += "\n" + std::string((depth + 1) * indent, ' ');
            out += escape_str(k);
            out += (indent >= 0 ? ": " : ":");
            out += v.dump(indent, depth + 1);
        }
        if (indent >= 0) out += "\n" + std::string(depth * indent, ' ');
        out += "}";
        return out;
    }
};

class JsonParser {
public:
    explicit JsonParser(std::string_view src, bool reject_dup_keys = false)
        : src_(src), reject_dup_(reject_dup_keys) {}

    JsonVal parse() {
        skip_ws();
        JsonVal v = parse_value(0);
        skip_ws();
        if (pos_ != src_.size()) throw std::runtime_error("trailing JSON characters");
        return v;
    }

private:
    std::string_view src_;
    size_t pos_ = 0;
    bool reject_dup_;

    void skip_ws() {
        while (pos_ < src_.size() && (src_[pos_] == ' ' || src_[pos_] == '\t' || src_[pos_] == '\n' || src_[pos_] == '\r')) {
            ++pos_;
        }
    }

    char peek() const {
        if (pos_ >= src_.size()) throw std::runtime_error("unexpected end of JSON");
        return src_[pos_];
    }

    char get() {
        char c = peek();
        ++pos_;
        return c;
    }

    static void append_utf8(std::string& out, uint32_t cp) {
        if (cp <= 0x7F) {
            out += static_cast<char>(cp);
        } else if (cp <= 0x7FF) {
            out += static_cast<char>(0xC0 | (cp >> 6));
            out += static_cast<char>(0x80 | (cp & 0x3F));
        } else if (cp <= 0xFFFF) {
            out += static_cast<char>(0xE0 | (cp >> 12));
            out += static_cast<char>(0x80 | ((cp >> 6) & 0x3F));
            out += static_cast<char>(0x80 | (cp & 0x3F));
        } else {
            out += static_cast<char>(0xF0 | (cp >> 18));
            out += static_cast<char>(0x80 | ((cp >> 12) & 0x3F));
            out += static_cast<char>(0x80 | ((cp >> 6) & 0x3F));
            out += static_cast<char>(0x80 | (cp & 0x3F));
        }
    }

    uint32_t hex4() {
        if (pos_ + 4 > src_.size()) throw std::runtime_error("truncated unicode escape");
        uint32_t val = 0;
        for (int i = 0; i < 4; ++i) {
            char c = src_[pos_++];
            val <<= 4;
            if (c >= '0' && c <= '9') val |= (c - '0');
            else if (c >= 'a' && c <= 'f') val |= (c - 'a' + 10);
            else if (c >= 'A' && c <= 'F') val |= (c - 'A' + 10);
            else throw std::runtime_error("invalid hex digit");
        }
        return val;
    }

    std::string parse_string() {
        if (get() != '"') throw std::runtime_error("expected '\"'");
        std::string out;
        while (pos_ < src_.size()) {
            char c = get();
            if (c == '"') return out;
            if (static_cast<unsigned char>(c) < 0x20) throw std::runtime_error("control char in JSON string");
            if (c == '\\') {
                char esc = get();
                switch (esc) {
                    case '"': out += '"'; break;
                    case '\\': out += '\\'; break;
                    case '/': out += '/'; break;
                    case 'b': out += '\b'; break;
                    case 'f': out += '\f'; break;
                    case 'n': out += '\n'; break;
                    case 'r': out += '\r'; break;
                    case 't': out += '\t'; break;
                    case 'u': {
                        uint32_t cp = hex4();
                        if (cp >= 0xD800 && cp <= 0xDBFF) {
                            if (pos_ + 2 <= src_.size() && src_[pos_] == '\\' && src_[pos_ + 1] == 'u') {
                                pos_ += 2;
                                uint32_t low = hex4();
                                if (low < 0xDC00 || low > 0xDFFF) throw std::runtime_error("bad surrogate");
                                cp = 0x10000 + (((cp - 0xD800) << 10) | (low - 0xDC00));
                            } else {
                                throw std::runtime_error("unpaired surrogate");
                            }
                        }
                        append_utf8(out, cp);
                        break;
                    }
                    default: throw std::runtime_error("invalid JSON escape");
                }
            } else {
                out += c;
            }
        }
        throw std::runtime_error("unterminated JSON string");
    }

    JsonVal parse_number() {
        size_t start = pos_;
        if (src_[pos_] == '-') ++pos_;
        if (pos_ >= src_.size() || !std::isdigit(static_cast<unsigned char>(src_[pos_]))) {
            throw std::runtime_error("invalid JSON number");
        }
        if (src_[pos_] == '0') {
            ++pos_;
        } else {
            while (pos_ < src_.size() && std::isdigit(static_cast<unsigned char>(src_[pos_]))) ++pos_;
        }
        bool is_float = false;
        if (pos_ < src_.size() && src_[pos_] == '.') {
            is_float = true;
            ++pos_;
            if (pos_ >= src_.size() || !std::isdigit(static_cast<unsigned char>(src_[pos_]))) {
                throw std::runtime_error("invalid fraction");
            }
            while (pos_ < src_.size() && std::isdigit(static_cast<unsigned char>(src_[pos_]))) ++pos_;
        }
        if (pos_ < src_.size() && (src_[pos_] == 'e' || src_[pos_] == 'E')) {
            is_float = true;
            ++pos_;
            if (pos_ < src_.size() && (src_[pos_] == '+' || src_[pos_] == '-')) ++pos_;
            if (pos_ >= src_.size() || !std::isdigit(static_cast<unsigned char>(src_[pos_]))) {
                throw std::runtime_error("invalid exponent");
            }
            while (pos_ < src_.size() && std::isdigit(static_cast<unsigned char>(src_[pos_]))) ++pos_;
        }
        std::string token(src_.substr(start, pos_ - start));
        if (!is_float) {
            try {
                size_t idx = 0;
                int64_t v = std::stoll(token, &idx, 10);
                if (idx == token.size()) return JsonVal(v);
            } catch (...) {}
        }
        double d = std::stod(token);
        if (!std::isfinite(d)) throw std::runtime_error("non-finite JSON number");
        return JsonVal(d);
    }

    JsonVal parse_value(int depth) {
        if (depth > 128) throw std::runtime_error("JSON nesting too deep");
        skip_ws();
        char c = peek();
        if (c == '"') return JsonVal(parse_string());
        if (c == '{') {
            get();
            JsonObject obj;
            skip_ws();
            if (peek() == '}') {
                get();
                return JsonVal(std::move(obj));
            }
            while (true) {
                skip_ws();
                std::string k = parse_string();
                skip_ws();
                if (get() != ':') throw std::runtime_error("expected ':'");
                JsonVal v = parse_value(depth + 1);
                if (reject_dup_ && obj.contains(k)) {
                    throw std::runtime_error("duplicate JSON field");
                }
                obj[std::move(k)] = std::move(v);
                skip_ws();
                char sep = get();
                if (sep == '}') break;
                if (sep != ',') throw std::runtime_error("expected ',' or '}'");
            }
            return JsonVal(std::move(obj));
        }
        if (c == '[') {
            get();
            JsonArray arr;
            skip_ws();
            if (peek() == ']') {
                get();
                return JsonVal(std::move(arr));
            }
            while (true) {
                arr.push_back(parse_value(depth + 1));
                skip_ws();
                char sep = get();
                if (sep == ']') break;
                if (sep != ',') throw std::runtime_error("expected ',' or ']'");
            }
            return JsonVal(std::move(arr));
        }
        if (c == 't') {
            if (src_.substr(pos_, 4) != "true") throw std::runtime_error("expected true");
            pos_ += 4;
            return JsonVal(true);
        }
        if (c == 'f') {
            if (src_.substr(pos_, 5) != "false") throw std::runtime_error("expected false");
            pos_ += 5;
            return JsonVal(false);
        }
        if (c == 'n') {
            if (src_.substr(pos_, 4) != "null") throw std::runtime_error("expected null");
            pos_ += 4;
            return JsonVal(nullptr);
        }
        return parse_number();
    }
};

inline JsonVal parse_json(std::string_view src, bool reject_dup_keys = false) {
    return JsonParser(src, reject_dup_keys).parse();
}

}  // namespace lab
