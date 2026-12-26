"""改公开源码用的小工具：保持原来的换行符，每处替换都必须恰好命中一次。"""
def edit(p, pairs):
    b = open(p, 'rb').read(); crlf = b'\r\n' in b
    s = b.decode('utf8').replace('\r\n', '\n')
    for a, c in pairs:
        assert s.count(a) == 1, (p, s.count(a), a[:120])
        s = s.replace(a, c)
    open(p, 'wb').write((s.replace('\n', '\r\n') if crlf else s).encode('utf8'))
