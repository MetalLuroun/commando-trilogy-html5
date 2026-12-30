import struct
import zlib
import sys
import os

def decompress_swf(path):
    with open(path, 'rb') as f:
        raw = f.read()
    sig = raw[:3]
    if sig == b'CWS':
        body = zlib.decompress(raw[8:])
    elif sig == b'FWS':
        body = raw[8:]
    else:
        raise ValueError(f"Unsupported sig {sig}")
    nbits = body[0] >> 3
    total_bits = 5 + 4 * nbits
    byte_pos = (total_bits + 7) // 8 + 4
    return body, byte_pos

def extract_abcs(path):
    body, offset = decompress_swf(path)
    abcs = []
    while offset + 2 <= len(body):
        code_len = struct.unpack('<H', body[offset:offset+2])[0]
        offset += 2
        tcode = code_len >> 6
        tlen = code_len & 0x3F
        if tlen == 0x3F:
            tlen = struct.unpack('<I', body[offset:offset+4])[0]
            offset += 4
        tdata = body[offset:offset+tlen]
        offset += tlen
        if tcode == 0:
            break
        elif tcode == 82:
            nul = tdata.find(b'\x00', 4)
            name = tdata[4:nul].decode('utf-8', errors='replace')
            abcs.append((name, tdata[nul+1:]))
        elif tcode == 72:
            abcs.append(('', tdata))
    return abcs

class ABCReader:
    def __init__(self, data):
        self.data = data
        self.pos = 0

    def u8(self):
        v = self.data[self.pos]
        self.pos += 1
        return v

    def u16(self):
        v = struct.unpack_from('<H', self.data, self.pos)[0]
        self.pos += 2
        return v

    def s24(self):
        b0, b1, b2 = self.data[self.pos:self.pos+3]
        self.pos += 3
        v = b0 | (b1 << 8) | (b2 << 16)
        if v & 0x800000:
            v -= 0x1000000
        return v

    def u30(self):
        res = 0
        shift = 0
        for _ in range(5):
            b = self.data[self.pos]
            self.pos += 1
            res |= (b & 0x7F) << shift
            if not (b & 0x80):
                break
            shift += 7
        return res

    def s32(self):
        res = 0
        shift = 0
        for _ in range(5):
            b = self.data[self.pos]
            self.pos += 1
            res |= (b & 0x7F) << shift
            shift += 7
            if not (b & 0x80):
                if shift < 32 and (b & 0x40):
                    res |= -(1 << shift)
                break
        if res >= 0x80000000:
            res -= 0x100000000
        return res

    def d64(self):
        v = struct.unpack_from('<d', self.data, self.pos)[0]
        self.pos += 8
        return v

    def read_bytes(self, n):
        v = self.data[self.pos:self.pos+n]
        self.pos += n
        return v

class ABCFile:
    def __init__(self, data):
        r = ABCReader(data)
        self.minor = r.u16()
        self.major = r.u16()

        # Constant pool
        c = r.u30()
        self.ints = [0] + [(r.u30() + (1<<31)) % (1<<32) - (1<<31) for _ in range(max(0,c-1))]
        c = r.u30()
        self.uints = [0] + [r.u30() for _ in range(max(0, c - 1))]
        c = r.u30()
        self.doubles = [0.0] + [r.d64() for _ in range(max(0, c - 1))]
        self.str_count = r.pos
        c = r.u30()
        self.str_index,self.str_begin = [],r.pos
        self.strings = ['']
        for _ in range(max(0, c - 1)):
            self.str_index.append(r.pos)
            slen = r.u30()
            self.strings.append(r.read_bytes(slen).decode('utf-8', errors='replace'))

        self.str_end = r.pos
        c = r.u30()
        self.namespaces = [(0, '')]
        for _ in range(max(0, c - 1)):
            kind = r.u8()
            name_idx = r.u30()
            self.namespaces.append((kind, self.strings[name_idx]))

        c = r.u30()
        self.ns_sets = [[]]
        for _ in range(max(0, c - 1)):
            cnt = r.u30()
            self.ns_sets.append([r.u30() for _ in range(cnt)])

        self.mn_count = r.pos
        c = r.u30()
        self.mn_index,self.mn_begin = [],r.pos
        self.multinames = [None]
        for _ in range(max(0, c - 1)):
            self.mn_index.append(r.pos)
            kind = r.u8()
            if kind in (0x07, 0x0D): # QName, QNameA
                ns = r.u30()
                name = r.u30()
                self.multinames.append(('QName', ns, name))
            elif kind in (0x0F, 0x10): # RTQName, RTQNameA
                name = r.u30()
                self.multinames.append(('RTQName', name))
            elif kind in (0x11, 0x12): # RTQNameL, RTQNameLA
                self.multinames.append(('RTQNameL',))
            elif kind in (0x09, 0x0E): # Multiname, MultinameA
                name = r.u30()
                nss = r.u30()
                self.multinames.append(('Multiname', name, nss))
            elif kind in (0x1B, 0x1C): # MultinameL, MultinameLA
                nss = r.u30()
                self.multinames.append(('MultinameL', nss))
            elif kind == 0x1D: # TypeName (Vector.<T>)
                qname = r.u30()
                pcnt = r.u30()
                params = [r.u30() for _ in range(pcnt)]
                self.multinames.append(('TypeName', qname, params))
            else:
                raise ValueError(f"Unknown multiname kind {hex(kind)}")

        self.mn_end = r.pos
        # Methods
        mcnt = r.u30()
        self.methods = []
        for i in range(mcnt):
            pcnt = r.u30()
            ret_type = r.u30()
            param_types = [r.u30() for _ in range(pcnt)]
            name_idx = r.u30()
            flags = r.u8()
            defaults = []
            if flags & 0x08: # HAS_OPTIONAL
                ocnt = r.u30()
                for _ in range(ocnt):
                    defaults.append((r.u30(), r.u8()))
            if flags & 0x80: # HAS_PARAM_NAMES
                for _ in range(pcnt):
                    r.u30()
            self.methods.append({
                'idx': i, 'name': self.strings[name_idx],
                'defaults':defaults,'ret': ret_type, 'params': param_types, 'flags': flags
            })

        # Metadata
        mdcnt = r.u30()
        for _ in range(mdcnt):
            r.u30() # name
            icnt = r.u30()
            for _ in range(icnt):
                r.u30(); r.u30()

        # Instances & Classes
        def read_traits():
            tcnt = r.u30()
            traits = []
            for _ in range(tcnt):
                tname = r.u30()
                kind_attr = r.u8()
                kind = kind_attr & 0x0F
                attr = kind_attr >> 4
                tinfo = {'name': self.mn_str(tname), 'kind': kind,'mn':tname}
                if kind in (0, 6): # Slot, Const
                    tinfo['slot_id'] = r.u30()
                    tinfo['type'] = self.mn_str(r.u30())
                    vidx = r.u30()
                    if vidx != 0:
                        tinfo['value']=(vidx,r.u8()) # vkind
                elif kind in (1, 2, 3): # Method, Getter, Setter
                    tinfo['disp_id'] = r.u30()
                    tinfo['method'] = r.u30()
                elif kind == 4: # Class
                    tinfo['slot_id'] = r.u30()
                    tinfo['classi'] = r.u30()
                elif kind == 5: # Function
                    tinfo['slot_id'] = r.u30()
                    tinfo['method'] = r.u30()
                else:
                    raise ValueError(f"Unknown trait kind {kind}")
                if attr & 0x04: # ATTR_Metadata
                    mc = r.u30()
                    for _ in range(mc):
                        r.u30()
                traits.append(tinfo)
            return traits

        ccnt = r.u30()
        self.instances = []
        for _ in range(ccnt):
            name = self.mn_str(r.u30())
            super_name = self.mn_str(r.u30())
            flags = r.u8()
            if flags & 0x08:
                r.u30() # protectedNs
            icnt = r.u30()
            ifaces = [self.mn_str(r.u30()) for _ in range(icnt)]
            iinit = r.u30()
            traits = read_traits()
            self.instances.append({
                'name': name, 'super': super_name, 'flags': flags,
                'ifaces': ifaces, 'iinit': iinit, 'traits': traits
            })

        self.classes = []
        for _ in range(ccnt):
            cinit = r.u30()
            traits = read_traits()
            self.classes.append({'cinit': cinit, 'traits': traits})

        scnt = r.u30()
        self.scripts = []
        for _ in range(scnt):
            sinit = r.u30()
            traits = read_traits()
            self.scripts.append({'init': sinit, 'traits': traits})

        bcnt = r.u30()
        self.bodies = {}
        for _ in range(bcnt):
            midx = r.u30()
            begin = r.pos
            max_stack = r.u30()
            local_cnt = r.u30()
            init_scope = r.u30()
            max_scope = r.u30()
            clen = r.u30()
            code = r.read_bytes(clen)
            ecnt = r.u30()
            regions = [tuple(r.u30() for _ in range(5)) for _ in range(ecnt)]
            end = r.pos
            traits = read_traits()
            self.bodies[midx] = {"init":init_scope,"scope":max_scope,"begin":begin,"end":end,"exceptions":ecnt,"regions":regions,'code': code, 'max_stack': max_stack, 'locals': local_cnt, 'traits': traits}

    def mn_str(self, idx):
        if idx == 0 or idx >= len(self.multinames):
            return '*'
        mn = self.multinames[idx]
        if mn[0] == 'QName':
            ns = self.namespaces[mn[1]][1]
            nm = self.strings[mn[2]]
            return f"{ns}.{nm}" if ns else nm
        elif mn[0] == 'Multiname':
            return self.strings[mn[1]]
        elif mn[0] == 'RTQName':
            return self.strings[mn[1]]
        elif mn[0] == 'TypeName':
            base = self.mn_str(mn[1])
            ps = ','.join(self.mn_str(p) for p in mn[2])
            return f"{base}.<{ps}>"
        else:
            return mn[0]
