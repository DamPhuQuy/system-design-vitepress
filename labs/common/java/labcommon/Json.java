package labcommon;

import java.util.*;

public final class Json {
    private final String src;
    private final boolean rejectDup;
    private int pos = 0;

    private Json(String src, boolean rejectDup) {
        this.src = src;
        this.rejectDup = rejectDup;
    }

    public static Object parse(String text) {
        return parse(text, false);
    }

    public static Object parseUnique(String text) {
        return parse(text, true);
    }

    public static Object parse(String text, boolean rejectDuplicateKeys) {
        Json p = new Json(text, rejectDuplicateKeys);
        p.skipWs();
        Object v = p.parseValue(0);
        p.skipWs();
        if (p.pos != p.src.length()) throw new IllegalArgumentException("trailing JSON characters");
        return v;
    }

    private void skipWs() {
        while (pos < src.length()) {
            char c = src.charAt(pos);
            if (c == ' ' || c == '\t' || c == '\n' || c == '\r') pos++;
            else break;
        }
    }

    private char peek() {
        if (pos >= src.length()) throw new IllegalArgumentException("unexpected EOF");
        return src.charAt(pos);
    }

    private char get() {
        char c = peek();
        pos++;
        return c;
    }

    private Object parseValue(int depth) {
        if (depth > 128) throw new IllegalArgumentException("nesting too deep");
        skipWs();
        char c = peek();
        if (c == '"') return parseString();
        if (c == '{') return parseObject(depth + 1);
        if (c == '[') return parseArray(depth + 1);
        if (c == 't') { expect("true"); return Boolean.TRUE; }
        if (c == 'f') { expect("false"); return Boolean.FALSE; }
        if (c == 'n') { expect("null"); return null; }
        return parseNumber();
    }

    private void expect(String lit) {
        if (!src.startsWith(lit, pos)) throw new IllegalArgumentException("expected " + lit);
        pos += lit.length();
    }

    private String parseString() {
        if (get() != '"') throw new IllegalArgumentException("expected '\"'");
        StringBuilder sb = new StringBuilder();
        while (pos < src.length()) {
            char c = get();
            if (c == '"') return sb.toString();
            if (c < 0x20) throw new IllegalArgumentException("control char in string");
            if (c == '\\') {
                char e = get();
                switch (e) {
                    case '"', '\\', '/' -> sb.append(e);
                    case 'b' -> sb.append('\b');
                    case 'f' -> sb.append('\f');
                    case 'n' -> sb.append('\n');
                    case 'r' -> sb.append('\r');
                    case 't' -> sb.append('\t');
                    case 'u' -> {
                        if (pos + 4 > src.length()) throw new IllegalArgumentException("bad unicode escape");
                        int code = Integer.parseInt(src.substring(pos, pos + 4), 16);
                        pos += 4;
                        sb.append((char) code);
                    }
                    default -> throw new IllegalArgumentException("bad escape");
                }
            } else {
                sb.append(c);
            }
        }
        throw new IllegalArgumentException("unterminated string");
    }

    private Map<String, Object> parseObject(int depth) {
        get(); // {
        Map<String, Object> map = new LinkedHashMap<>();
        skipWs();
        if (peek() == '}') { get(); return map; }
        while (true) {
            skipWs();
            String key = parseString();
            skipWs();
            if (get() != ':') throw new IllegalArgumentException("expected ':'");
            Object val = parseValue(depth);
            if (rejectDup && map.containsKey(key)) throw new IllegalArgumentException("duplicate JSON field");
            map.put(key, val);
            skipWs();
            char sep = get();
            if (sep == '}') break;
            if (sep != ',') throw new IllegalArgumentException("expected ',' or '}'");
        }
        return map;
    }

    private List<Object> parseArray(int depth) {
        get(); // [
        List<Object> list = new ArrayList<>();
        skipWs();
        if (peek() == ']') { get(); return list; }
        while (true) {
            list.add(parseValue(depth));
            skipWs();
            char sep = get();
            if (sep == ']') break;
            if (sep != ',') throw new IllegalArgumentException("expected ',' or ']'");
        }
        return list;
    }

    private Number parseNumber() {
        int start = pos;
        if (src.charAt(pos) == '-') pos++;
        if (pos >= src.length() || !Character.isDigit(src.charAt(pos))) throw new IllegalArgumentException("bad number");
        if (src.charAt(pos) == '0') pos++;
        else while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++;
        boolean flt = false;
        if (pos < src.length() && src.charAt(pos) == '.') {
            flt = true;
            pos++;
            if (pos >= src.length() || !Character.isDigit(src.charAt(pos))) throw new IllegalArgumentException("bad fraction");
            while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++;
        }
        if (pos < src.length() && (src.charAt(pos) == 'e' || src.charAt(pos) == 'E')) {
            flt = true;
            pos++;
            if (pos < src.length() && (src.charAt(pos) == '+' || src.charAt(pos) == '-')) pos++;
            if (pos >= src.length() || !Character.isDigit(src.charAt(pos))) throw new IllegalArgumentException("bad exp");
            while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++;
        }
        String tok = src.substring(start, pos);
        if (!flt) {
            try { return Long.parseLong(tok); } catch (NumberFormatException ignored) {}
        }
        double d = Double.parseDouble(tok);
        if (!Double.isFinite(d)) throw new IllegalArgumentException("non-finite number");
        return d;
    }

    public static String stringify(Object val, boolean sortKeys, int indent) {
        StringBuilder sb = new StringBuilder();
        write(sb, val, sortKeys, indent, 0);
        return sb.toString();
    }

    private static void write(StringBuilder sb, Object val, boolean sortKeys, int indent, int depth) {
        if (val == null) { sb.append("null"); return; }
        if (val instanceof Boolean b) { sb.append(b ? "true" : "false"); return; }
        if (val instanceof Integer || val instanceof Long) { sb.append(val.toString()); return; }
        if (val instanceof Number n) {
            double d = n.doubleValue();
            if (!Double.isFinite(d)) throw new IllegalArgumentException("non-finite double");
            sb.append(Double.toString(d));
            return;
        }
        if (val instanceof String s) { escape(sb, s); return; }
        if (val instanceof Object[] arr) {
            write(sb, Arrays.asList(arr), sortKeys, indent, depth);
            return;
        }
        if (val instanceof List<?> list) {
            if (list.isEmpty()) { sb.append("[]"); return; }
            sb.append('[');
            for (int i = 0; i < list.size(); i++) {
                if (i > 0) sb.append(',');
                if (indent > 0) sb.append('\n').append(" ".repeat((depth + 1) * indent));
                write(sb, list.get(i), sortKeys, indent, depth + 1);
            }
            if (indent > 0) sb.append('\n').append(" ".repeat(depth * indent));
            sb.append(']');
            return;
        }
        if (val instanceof Map<?, ?> map) {
            if (map.isEmpty()) { sb.append("{}"); return; }
            List<String> keys = new ArrayList<>();
            for (Object k : map.keySet()) keys.add(String.valueOf(k));
            if (sortKeys) Collections.sort(keys);
            sb.append('{');
            for (int i = 0; i < keys.size(); i++) {
                if (i > 0) sb.append(',');
                if (indent > 0) sb.append('\n').append(" ".repeat((depth + 1) * indent));
                String k = keys.get(i);
                escape(sb, k);
                sb.append(indent > 0 ? ": " : ":");
                write(sb, map.get(k), sortKeys, indent, depth + 1);
            }
            if (indent > 0) sb.append('\n').append(" ".repeat(depth * indent));
            sb.append('}');
            return;
        }
        throw new IllegalArgumentException("Unsupported JSON value: " + val.getClass());
    }

    private static void escape(StringBuilder sb, String s) {
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\b' -> sb.append("\\b");
                case '\f' -> sb.append("\\f");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
                    else sb.append(c);
                }
            }
        }
        sb.append('"');
    }

    @SuppressWarnings("unchecked")
    public static Map<String, Object> asObj(Object o) { return (Map<String, Object>) o; }
    @SuppressWarnings("unchecked")
    public static List<Object> asArr(Object o) { return (List<Object>) o; }
    public static long asLong(Object o) { return ((Number) o).longValue(); }
    public static double asDouble(Object o) { return ((Number) o).doubleValue(); }
    public static String asStr(Object o) { return (String) o; }
}
