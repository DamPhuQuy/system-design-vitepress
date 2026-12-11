
<a id="sec-0-5"></a>

### 0.5. Networking from local sockets to the Internet

[Part 0](#sd-0) · [Contents](#contents)

Suppose TủĐề runs on your laptop. Your browser opens `http://127.0.0.1:18080/papers.txt`. Your teammate types the same URL and gets a connection error. The address `127.0.0.1` means “this host” in each person's network environment. Your teammate has asked their own computer for the file.

To explain what must change, start with two programs on one machine. Then move the client to a second machine on the same network and finally to another network.

#### A local connection you can inspect

A *socket* is an endpoint a program uses to send or receive data through the operating system. The Internet Protocol (IP) carries packets between network locations identified by IP addresses. Two common transport protocols use IP to communicate between programs. The Transmission Control Protocol (TCP) supplies a stream of bytes. The User Datagram Protocol (UDP) sends separate messages. A *port* is a 16-bit number that helps the receiving system deliver traffic to the right socket. TCP and UDP have separate port spaces. A web address, or URL, can specify a port explicitly. Otherwise the Hypertext Transfer Protocol (HTTP) normally uses TCP port 80. Its secure form, HTTPS, normally uses port 443.

In a Linux terminal, serve one small file from a fresh temporary directory. Keep the server running while you use a second terminal. The Python server is a teaching tool. Binding it to loopback keeps the exercise local.

```bash
lab=$(mktemp -d)
printf 'DSP past papers\n' > "$lab/papers.txt"
python3 -m http.server 18080 --bind 127.0.0.1 --directory "$lab"
```

In the second terminal, inspect the listener and request two paths. The `--noproxy` option keeps environment proxy settings out of these local experiments.

```bash
ss -ltn 'sport = :18080'
curl --noproxy '*' -i http://127.0.0.1:18080/papers.txt
curl --noproxy '*' -i http://127.0.0.1:18080/missing.txt
```

In `ss`, `-l` selects listeners, `-t` selects TCP, and `-n` keeps addresses and ports numeric. Expect a listener on `127.0.0.1:18080`. The first request should return HTTP 200 with the text you wrote. The second should return 404. Both requests reached an HTTP server. Stop it with Ctrl+C and repeat the first request. On an ordinary local setup with no replacement listener, the connection is refused before an HTTP status exists. Restart the server if you want to use it in the proxy lab below.

A TCP server normally asks the kernel to `bind` a socket to a local address and port, `listen` for connections, and `accept` each established connection. The listening socket remains available. Each successful `accept` gives the application a separate connected socket. The client normally lets the kernel choose a temporary local port when it calls `connect`.

| Transport | Client endpoint | Server endpoint |
|---|---|---|
| TCP | `127.0.0.1:53192` | `127.0.0.1:18080` |
| TCP | `127.0.0.1:53193` | `127.0.0.1:18080` |

The example ports differ on the client side. That lets the kernel distinguish two simultaneous connections to the same service using the protocol and both address-port pairs. A short transfer may finish before you can see it in `ss -tn`. A `TIME-WAIT` entry after close is normal TCP state that helps handle delayed segments. It does not by itself prove a socket leak.

The bind address matters when you move the client. Binding `0.0.0.0` generally accepts traffic addressed to any local IPv4 interface, subject to routing and access policy. Give the client a reachable address or name. IPv6 uses `::1` for loopback and `::` for the unspecified address. Whether an IPv6 wildcard listener also accepts IPv4 depends on configuration. Inside a typical container, loopback refers to that container's network namespace. Publishing a host port and binding a process inside the container are separate steps.

See [Linux socket(7)](https://man7.org/linux/man-pages/man7/socket.7.html), [ip(7)](https://man7.org/linux/man-pages/man7/ip.7.html), [ss(8)](https://man7.org/linux/man-pages/man8/ss.8.html), and [Python's HTTP server](https://docs.python.org/3/library/http.server.html).

#### How several kinds of address fit in one transmission

When the client moves to another machine, several pieces of software and hardware must cooperate. As application data moves down the stack, each layer carries data from the layer above and adds information for its own task. This is *encapsulation*. On a typical wired network, Ethernet delivers data across the local link and Transport Layer Security (TLS) protects the HTTP exchange. For HTTPS over TCP and Ethernet, the receiver works back up through these layers.

| Unit | What its information helps decide | Scope |
|---|---|---|
| Ethernet frame | Which network interface should receive this frame on the local link? | One link |
| IP packet | Which destination IP should routers forward toward? | Across networks |
| TCP segment | Which connection owns these bytes, and where do they fit in its stream? | Between transport endpoints |
| TLS record | Can the peer verify and decrypt these bytes? | Between TLS endpoints |
| HTTP message | Which operation, resource, headers, and content did the sender supply? | Between HTTP peers |

These units need not line up. A response can span many TCP segments, and one segment can carry bytes from several small application writes. A proxy can end one connection and open another. When drawing a request path, give each connection its own endpoints.

A link's maximum transmission unit (MTU) limits the packet size it carries directly. With a 1,500-byte IP MTU, a 20-byte IPv4 header, and a 20-byte TCP header, at most 1,460 TCP payload bytes fit under those assumptions. TCP options, other IP versions, tunnels, and encryption can reduce the application bytes per packet. If a small request works but large transfers stall, path MTU is one hypothesis alongside buffering, loss, and timeouts. Avoid deriving a universal application message size from one Ethernet example.

#### Read a subnet in binary

A bit holds 0 or 1. Eight bits form an octet, with 256 possible values from 0 through 255. An IPv4 address contains 32 bits written as four decimal octets. Within an octet the bit positions have weights 128, 64, 32, 16, 8, 4, 2, and 1. For example, $77=64+8+4+1$, so its eight bits are `01001101`.

In classless inter-domain routing (CIDR), `/p` fixes the first $p$ bits of the network prefix. The remaining $32-p$ bits vary within that block. A subnet mask has ones at the fixed positions and zeros elsewhere. Bitwise AND keeps a bit only where both inputs have a one. Applying the mask to an address therefore clears the variable bits and yields the network address.

Take `192.168.10.77/26`. The first 24 bits are fixed. Two more bits come from the final octet.

| Quantity | Final octet in binary | Final octet in decimal |
|---|---|---:|
| Host address | `01001101` | 77 |
| Mask | `11000000` | 192 |
| Address AND mask | `01000000` | 64 |
| Same prefix with every host bit set | `01111111` | 127 |

The full mask is `255.255.255.192`. The block is `192.168.10.64/26` with $2^6=64$ addresses. On a conventional IPv4 LAN, .64 identifies the network, .127 is its broadcast address, and .65 through .126 are possible host addresses. Providers can reserve more. Point-to-point prefixes and individual host routes have different rules. IPv6 uses 128 bits and has no broadcast address. The prefix calculation still applies.

A destination of `192.168.10.100` shares this prefix. A destination of `192.168.10.140` falls in the next block, even though the first three decimal octets match. Check your arithmetic with the Python standard library.

```python
if not __debug__:
    raise RuntimeError("Run this exercise without -O or PYTHONOPTIMIZE so its assertions execute")

from ipaddress import ip_interface, ip_address

host = ip_interface("192.168.10.77/26")
net = host.network
print(net, net.netmask, net.num_addresses, net.broadcast_address)
assert ip_address("192.168.10.100") in net
assert ip_address("192.168.10.140") not in net
```

See [CIDR, RFC 4632](https://www.rfc-editor.org/rfc/rfc4632.html) and [IPv6, RFC 8200](https://www.rfc-editor.org/rfc/rfc8200.html).

#### Follow one packet through a switch and a router

Suppose the host has the following routes in one ordinary routing table. An on-link route means the host can send a frame directly to the next peer on that link. A gateway is a router reachable through such a link.

| Destination prefix | Action |
|---|---|
| `192.168.10.64/26` | Send directly on the local Ethernet interface |
| `10.20.0.0/16` | Send to the campus router at `192.168.10.66` |
| `0.0.0.0/0` | Send to the default router at `192.168.10.65` |

For `10.20.5.7`, both the second and third rows match. The kernel chooses the more specific prefix, `/16`, under ordinary longest-prefix routing. A default route matches every IPv4 address, so it covers destinations without a more specific match. Policy routing can select different tables. On Linux, inspect the decision with `ip route get 10.20.5.7`. It reports what your own machine would do. It does not send a test request.

Ethernet uses local link addresses called MAC addresses. The sending host now needs the MAC address of `192.168.10.66`. If its neighbor cache has no entry, it can broadcast an IPv4 Address Resolution Protocol (ARP) request on the local network. The router replies with its link address. A switch learns which source MAC addresses it sees on each port and uses its forwarding table to send frames toward known destinations. It can flood a broadcast or unknown destination within the relevant local network.

The first frame goes to the **router's MAC address**. Its IP packet still targets **`10.20.5.7`**. The router removes the incoming link framing, checks the destination, decrements the IPv4 time to live, chooses its next hop, and sends a new frame on the outgoing link. The hop limit prevents a routing loop from circulating a packet indefinitely. Without address translation, the destination IP stays the same across those hops. For an on-link peer such as .100 the host instead resolves the peer's own MAC. IPv6 uses Neighbor Discovery for this task.

Inspect your own environment with `ip -br addr`, `ip route`, and `ip neigh`. A neighbor table may be empty before traffic. It normally contains local next hops, so do not expect an entry for every website. See [ARP, RFC 826](https://www.rfc-editor.org/rfc/rfc826.html), [IPv6 Neighbor Discovery, RFC 4861](https://www.rfc-editor.org/rfc/rfc4861.html), and [ip-route(8)](https://man7.org/linux/man-pages/man8/ip-route.8.html). [Stanford CS144](https://cs144.github.io/) develops the same distinction through network-interface and router assignments.

#### Trace the return path through NAT

Network address translation (NAT) rewrites addresses as packets cross a boundary. Private IPv4 addresses can recur in many networks. A common gateway lets several private clients share a public address by translating both source addresses and ports. The public-looking addresses below belong to documentation ranges.

| Packet observed | Source | Destination |
|---|---|---|
| Client sends | `192.168.10.77:53192` | `203.0.113.8:443` |
| Gateway forwards outside | `198.51.100.9:61001` | `203.0.113.8:443` |
| Server replies | `203.0.113.8:443` | `198.51.100.9:61001` |
| Gateway maps reply back inside | `203.0.113.8:443` | `192.168.10.77:53192` |

This form of NAT is also called network address and port translation (NAPT). The gateway remembers enough state to reverse the mapping. A second client using the same private source port can receive a different external port. If idle state expires, later traffic can fail even when both applications still think the session exists. Unsolicited inbound connections need a reachable destination, suitable forwarding or an ingress service, and permission under the network policy. Check the return path as carefully as the outward route. See [Traditional NAT, RFC 3022](https://www.rfc-editor.org/rfc/rfc3022.html).

#### How TCP moves bytes and decides when to slow down

IP packets can disappear, arrive twice, or change order. TCP numbers bytes in each direction so peers can detect gaps, suppress duplicates, and deliver an ordered stream while the connection remains viable. In a normal three-way handshake, the client sends SYN with an initial sequence number. The server replies with SYN and an acknowledgment. The client acknowledges the server's starting sequence. Both directions now have sequence state.

Imagine the receiver expects byte 1,001. It receives bytes 1,001 through 1,500 and then 2,001 through 2,500. The cumulative acknowledgment remains 1,501, the next missing byte. Selective acknowledgment, when available, can tell the sender that the later range arrived. After the missing range arrives, the cumulative acknowledgment can advance to 2,501. The gap delays delivery of later bytes to the application. Loss detection and retransmission take time. If recovery fails, the application can see a broken connection.

Two limits govern how much the sender can have outstanding.

- **Flow control** protects the receiver. It advertises a receive window $rwnd$ based on available space. A slow reader can shrink that window to zero.
- **Congestion control** limits pressure on the path. The sender maintains a congestion window $cwnd$. Classic TCP grows its sending allowance as acknowledgments arrive, initially rapidly in slow start, and reduces it in response to congestion. Algorithms differ in the signals and growth rules they use.

For a simplified steady snapshot, let $F$ be unacknowledged bytes in flight. The room for additional data is approximately

$$
\max(0,\min(rwnd,cwnd)-F).
$$

If the receiver permits 64 KiB, congestion control permits 24 KiB, and 20 KiB are outstanding, only 4 KiB remain. Doubling the receiver buffer alone cannot raise that limit. If the receiver later advertises 8 KiB with 20 KiB still outstanding, the formula gives zero new ordinary data for now. Recovery, probing, pacing, and implementation details also affect actual sends. Chapter 4 relates this window to RTT and throughput. See [TCP, RFC 9293](https://www.rfc-editor.org/rfc/rfc9293.html), [TCP Congestion Control, RFC 5681](https://www.rfc-editor.org/rfc/rfc5681.html), and [Princeton's lecture on congestion control](https://www.princeton.edu/~chiangm/ele539l6.pdf).

UDP exposes individual datagrams. A receiver with too small a buffer may truncate a datagram. UDP itself provides no handshake, ordered delivery, retransmission, or congestion controller. An application can discard late voice samples, while a reliable protocol such as QUIC supplies its own recovery and congestion control over UDP. Decide what a missing, duplicated, or late message means before choosing. See [UDP Usage Guidelines, RFC 8085](https://www.rfc-editor.org/rfc/rfc8085.html).

**Exercise.** A student uploads an exam through a proxy. TCP acknowledges the final request bytes on the student's connection. Can the UI mark the upload durable? Which peer acknowledged those bytes?

**Answer.** The TCP endpoint at the proxy acknowledged receipt. The proxy may still be buffering the body, the next connection may fail, or storage may reject the write. The UI needs an application response or a status lookup tied to a documented durability condition.
