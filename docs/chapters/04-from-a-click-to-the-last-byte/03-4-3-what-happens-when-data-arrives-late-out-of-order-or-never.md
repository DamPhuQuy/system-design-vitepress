
<a id="sec-4-3"></a>

### 4.3. What happens when data arrives late, out of order, or never?

| Protocol | What it provides | Design consequence |
|---|---|---|
| TCP | An ordered byte stream with retransmission, flow control, and congestion control | One `send` may take several reads. One read may combine several sends. A custom protocol needs framing and size limits |
| UDP | Datagram boundaries survive delivery. Datagrams can go missing, arrive twice, or change order | Decide how to handle late arrivals and limit rate and size. Large datagrams risk fragmentation or loss |
| HTTP/1.1 | TCP connection reuse. Pipelined responses on one connection must arrive in order | Clients often open several connections, each with a cost |
| HTTP/2 | Multiple streams share a TCP connection | Responses can interleave. A missing TCP segment can hold up later data for several streams |
| HTTP/3 | HTTP over QUIC over UDP, with encryption and reliable ordering within each stream | Other streams can usually deliver their available data while one waits for retransmission. Streams still share resources and congestion control |

A TCP ACK confirms that the receiving transport got the corresponding bytes. A database can commit an enrollment just before the process dies, leaving the caller with an error. The API and storage design must preserve the enrollment rules. Likewise, a UDP source address and port prove little about identity. A phone can change addresses mid-session. For live media, prefer established protocols that handle sessions, encryption, jitter, and congestion. Use the socket exercises in the slides to observe loss and partial reads.

See [TCP, RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html), [UDP guidance, RFC 8085 §3](https://www.rfc-editor.org/rfc/rfc8085.html#section-3), [HTTP/2, RFC 9113](https://www.rfc-editor.org/rfc/rfc9113.html), [QUIC, RFC 9000 §2](https://www.rfc-editor.org/rfc/rfc9000.html#section-2), and [HTTP/3, RFC 9114](https://www.rfc-editor.org/rfc/rfc9114.html).

#### Local experiment with two messages

A client sends two messages back to back. Why could calling `recv(1024)` twice hang even if all the bytes arrived? This Python 3 experiment uses a pair of local stream sockets. Each frame starts with a four-byte big-endian payload length in bytes. Limiting each read to two bytes forces the receiver to handle short reads.

```python
if not __debug__:
    raise RuntimeError("Run this exercise without -O or PYTHONOPTIMIZE so its assertions execute")

import socket
import struct

def exact(sock, n):
    buf = bytearray()
    while len(buf) < n:
        chunk = sock.recv(min(2, n - len(buf)))
        if not chunk:
            raise EOFError("Connection closed before all bytes arrived")
        buf.extend(chunk)
    return bytes(buf)

def frame(data):
    return struct.pack("!I", len(data)) + data

def receive(sock):
    n, = struct.unpack("!I", exact(sock, 4))
    if n > 65536:
        raise ValueError("Message exceeds the size limit")
    return exact(sock, n)

a, b = socket.socketpair()
with a, b:
    a.sendall(frame("Đề".encode()) + frame(b"B"))
    a.shutdown(socket.SHUT_WR)
    assert receive(b).decode() == "Đề"
    assert receive(b) == b"B"
```

The first naive read could consume both messages. If the sender leaves the connection open, the next read can wait indefinitely. Replace the last frame with `frame(b"B")[:-1]` and keep the write-side shutdown. The `exact` function should report EOF on the truncated document. In production, set a deadline for the entire message too. HTTP libraries normally handle framing for you. See the [Python Socket HOWTO](https://docs.python.org/3/howto/sockets.html) and [Linux recv(2)](https://man7.org/linux/man-pages/man2/recv.2.html).
