import struct, zlib, math

def read_node(b, pos, wide):
    if wide:
        end, nprops, plen = struct.unpack_from('<QQQ', b, pos); pos += 24
    else:
        end, nprops, plen = struct.unpack_from('<III', b, pos); pos += 12
    if end == 0: return None, pos, b''
    nl = b[pos]; name = b[pos+1:pos+1+nl].decode('ascii','replace'); pos += 1+nl
    props = []; p = pos
    for _ in range(nprops):
        t = chr(b[p]); p += 1
        if t == 'S':
            l, = struct.unpack_from('<I', b, p); p += 4; props.append(b[p:p+l].decode('utf8','replace')); p += l
        elif t == 'Y': props.append(struct.unpack_from('<h', b, p)[0]); p += 2
        elif t == 'C': props.append(bool(b[p])); p += 1
        elif t == 'I': props.append(struct.unpack_from('<i', b, p)[0]); p += 4
        elif t == 'F': props.append(struct.unpack_from('<f', b, p)[0]); p += 4
        elif t == 'D': props.append(struct.unpack_from('<d', b, p)[0]); p += 8
        elif t == 'L': props.append(struct.unpack_from('<q', b, p)[0]); p += 8
        elif t == 'R':
            l, = struct.unpack_from('<I', b, p); p += 4; props.append(b[p:p+l]); p += l
        elif t in 'fdlib':
            alen, enc, clen = struct.unpack_from('<III', b, p); p += 12
            raw = b[p:p+clen]; p += clen
            if enc == 1: raw = zlib.decompress(raw)
            fmt = {'f':'f','d':'d','l':'q','i':'i','b':'b'}[t]
            props.append(list(struct.unpack('<%d%s' % (alen, fmt), raw[:alen*struct.calcsize(fmt)])))
        else:
            raise ValueError('bad prop type %r at %d' % (t, p))
    pos = p
    children = []
    hdr = 25 if wide else 13
    while pos < end:
        e2 = struct.unpack_from('<QQQ' if wide else '<III', b, pos)
        if e2[0] == 0: pos += hdr; break
        ch, pos = read_node(b, pos, wide)
        if ch: children.append(ch)
    pos = end
    return {'name': name, 'props': props, 'children': children}, pos

def parse(path):
    b = open(path,'rb').read()
    assert b[:20].startswith(b'Kaydara FBX Binary'), 'not fbx binary'
    ver, = struct.unpack_from('<I', b, 23)
    wide = ver >= 7500
    tops = []; p = 27; hdr = 25 if wide else 13
    while p < len(b) - hdr:
        e = struct.unpack_from('<QQQ' if wide else '<III', b, p)
        if e[0] == 0: break
        n, p = read_node(b, p, wide)
        if n: tops.append(n)
    return ver, {'name': '_top', 'props': [], 'children': tops}

def walk(n):
    yield n
    for c in n.get('children', []):
        yield from walk(c)

def find(n, name):
    return [c for c in n.get('children', []) if c['name'] == name]

def props70(n):
    out = {}
    for p70 in find(n, 'Properties70'):
        for p in find(p70, 'P'):
            k = p['props'][0]
            out[k] = p['props'][4:] if len(p['props']) > 4 else p['props'][0]
    return out

def parse_fbx(path):
    ver, root = parse(path)
    nodes = list(walk(root))
    models = {}
    for n in nodes:
        if n['name'] == 'Model' and len(n['props']) >= 3:
            uid = n['props'][0]; nm = n['props'][1].split('\x00')[0]; typ = n['props'][2]
            pr = props70(n)
            models[uid] = {'uid': uid, 'name': nm, 'type': typ, 'props': pr}
    cnodes = [n['props'] for n in nodes if n['name'] == 'C']
    parent = {}; children = {}
    for c in cnodes:
        if c[0] == 'OO':
            child, par = c[1], c[2]
            parent[child] = par
            children.setdefault(par, []).append(child)
    # fix links
    return ver, root, nodes, models, parent, children
