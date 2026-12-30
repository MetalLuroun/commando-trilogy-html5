"""Ahead-of-time AVM1 action compiler for this local movie.

Each ActionScript function and timeline entry becomes an ordinary JS function.
Constant pools, argument lists, jumps and register indices are resolved here.
Only values crossing a basic block boundary (or a variable-length enumeration)
need a dynamic operand stack. Generated code has no bytecode decoder.

Usage: python3 -B src/actions.py /path/to/C2.swf /private/site/code.js
"""
from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
import json
import math
from pathlib import Path
import struct

if __package__:
    from .timeline import action_records
else:
    from timeline import action_records


class CompileError(ValueError):
    """A malformed or unsupported opcode must fail the build, never disappear."""


def js(value):
    return json.dumps(value, ensure_ascii=True, separators=(',', ':'), allow_nan=False)


def literal(value):
    if isinstance(value, float):
        if not math.isfinite(value):
            return 'NaN' if math.isnan(value) else '-Infinity' if value < 0 else 'Infinity'
        if value == 0 and math.copysign(1, value) < 0:
            return '(-0)'
        if value.is_integer() and abs(value) < 2**53:
            value = int(value)
    return js(value)


@dataclass
class Region:
    start: int
    end: int
    instructions: list
    exits: tuple = ()


class Decoder:
    def __init__(self, at, data, stats):
        self.at = at
        self.data = data
        self.stats = stats
        self.pos = 0

    def read(self, n):
        p = self.pos
        self.pos += n
        if n < 0 or self.pos > len(self.data):
            raise CompileError(f'record overrun at {p+self.at}')
        return self.data[p:self.pos]

    def u8(self):
        return self.read(1)[0]

    def u16(self):
        return int.from_bytes(self.read(2), 'little')

    def name(self):
        p = self.pos
        stop = self.data.find(b'\0', p)
        if stop < 0:
            raise CompileError(f'unterminated label at {self.at+p}')
        self.pos = stop+1
        return self.data[p:stop].decode('utf-8')

    def value(self, pool):
        kind = self.u8()
        if kind == 0:
            return js(self.name())
        if kind == 1:
            return literal(struct.unpack('<f', self.read(4))[0])
        if kind == 2:
            return 'null'
        if kind == 3:
            return 'undefined'
        if kind == 4:
            return f'r[{self.u8()}]'
        if kind == 5:
            return 'true' if self.u8() else 'false'
        if kind == 6:
            pair = self.read(8)
            return literal(struct.unpack('<d', pair[4:]+pair[:4])[0])
        if kind == 7:
            return str(int.from_bytes(self.read(4), 'little', signed=True))
        if kind in (8, 9):
            i = self.u8() if kind == 8 else self.u16()
            if i >= len(pool):
                raise CompileError(f'bad constant {i} at {self.at+self.pos}')
            return pool[i]
        raise CompileError(f'unknown push type {kind} at {self.at+self.pos-1}')

    def parse(self, size, pool=(), exits=()):
        start = self.pos
        end = self.pos+size
        if end > len(self.data):
            raise CompileError(f'block overrun at {self.at+start}')
        ins = []
        while self.pos < end:
            addr = self.at+self.pos
            op = self.u8()
            self.stats[op] += 1
            count = self.u16() if op >= 128 else 0
            after = self.pos+count
            value = None
            if op == 0x88:
                pool = [js(self.name()) for _ in range(self.u16())]
            elif op == 0x96:
                value = []
                while self.pos < after:
                    value.append(self.value(pool))
            elif op in (0x99, 0x9d):
                value = self.at+after+int.from_bytes(self.read(2), 'little', signed=True)
            elif op in (0x8e, 0x9b):
                name = self.name()
                n = self.u16()
                count_r, flags = (self.u8(), self.u16()) if op == 0x8e else (4, 0)
                params = [(self.u8() if op == 0x8e else 0, self.name()) for _ in range(n)]
                length = self.u16()
                if self.pos != after:
                    raise CompileError(f'function header at {addr}')
                block = self.parse(length, pool)
                value = (name, count_r, flags, params, block)
                after += length
            elif op == 0x8f:
                flags = self.u8()
                sizes = [self.u16() for _ in range(3)]
                catcher = self.u8() if flags & 4 else self.name()
                if self.pos != after:
                    raise CompileError(f'try header at {addr}')
                after += sum(sizes)
                parts = [self.parse(n, pool, (self.at+after,)) for n in sizes]
                value = (flags, catcher, parts)
            elif op == 0x81:
                value = self.u16()+1
            elif op == 0x87:
                value = self.u8()
            elif op == 0x8c:
                value = self.name()
            elif op == 0x9f:
                bits = self.u8()
                value = (bool(bits & 1), self.u16() if bits & 2 else 0)
            elif op >= 128:
                raise CompileError(f'unsupported action {op:#04x} at {addr}')
            if self.pos != after or after > end:
                raise CompileError(f'bad action size {op:#04x} at {addr}')
            ins.append((addr, op, value))
        return Region(start+self.at, self.at+end, ins, exits)


# All expression strings below are created by the compiler, never by a movie.
# A string literal from the source is always escaped by json.dumps.
BINARY = {
    0x0a: '(+{x})+(+{y})', 0x0b: '{x} - {y}', 0x0c: '{x}*{y}', 0x0d: '{x}/{y}',
    0x0e: '+{x}===+{y}', 0x0f: '+{x}<+{y}',
    0x10: '!!{x}&&!!{y}', 0x11: '!!{x}||!!{y}',
    0x13: 'String({x})===String({y})', 0x21: 'String({x})+String({y})',
    0x22: 'a.prop(f,{x},{y})', 0x29: 'String({x})<String({y})',
    0x2b: 'a.cast({x},{y})', 0x3a: 'a.del({x},{y})', 0x3f: '{x}%{y}',
    0x47: '{x}+{y}', 0x48: '{x}<{y}', 0x49: '{x}=={y}', 0x4e: 'a.get({x},{y})',
    0x54: 'a.instance({x},{y})', 0x60: '{x}&{y}', 0x61: '{x}|{y}',
    0x62: '{x}^{y}', 0x63: '{x}<<{y}', 0x64: '{x}>>{y}', 0x65: '{x}>>>{y}',
    0x66: '{x}==={y}', 0x67: '{x}>{y}', 0x68: 'String({x})>String({y})',
}
UNARY = {
    0x12: '!{x}', 0x18: '(+{x})|0', 0x1c: 'a.read(f,{x})', 0x30: 'a.random({x})',
    0x3b: 'a.unset(f,{x})', 0x44: 'a.type({x})', 0x4a: '+({x})', 0x4b: 'String({x})',
    0x50: '(+{x})+1', 0x51: '(+{x})-1',
}
TRANSPORT = {4:'nextFrame', 5:'prevFrame', 6:'play', 7:'stop'}


class Emitter:
    def __init__(self):
        self.functions = []
        self.entries = []
        self.fn_count = 0
        self.nested_count = 0
        self.total_blocks = 0
        self.opcodes = Counter()

    def include(self, at, data):
        if not isinstance(at, int) or at < 0:
            raise CompileError('non-integer action offset')
        block = Decoder(at, data, self.opcodes).parse(len(data))
        name = self.function(block)
        self.entries.append((at, name))

    def function(self, block):
        code = Body(self)
        code.region(block)
        name = f'b{self.fn_count}'
        self.fn_count += 1
        temps = ','.join(f't{i}' for i in range(code.max_var))
        head = f'function {name}(a,f,r){{\n'
        if code.needs_stack:
            head += 'const s=[];\n'
        if temps:
            head += 'let '+temps+';\n'
        self.functions.append(head+'\n'.join(code.lines)+'\n}')
        return name

    def render(self, source_hash=''):
        scripts = dict(self.entries)
        if len(scripts) != len(self.entries):
            raise CompileError('duplicate action offsets')
        summary = {
            'sha256':source_hash, 'entries':len(scripts), 'functions': self.fn_count-len(scripts),
            'blocks': self.total_blocks, 'actions':sum(self.opcodes.values()),
            'opcodes':{f'{k:02x}':v for k,v in sorted(self.opcodes.items())},
        }
        header = '// Private build. Generated ahead of time from the supplied movie.\n'
        index = ',\n'.join(f'{at}:{name}' for at,name in self.entries)
        text = header+'\n'.join(self.functions)+'\nexport const entries={\n'+index+'\n};\n'
        text += 'export const summary='+js(summary)+';\n'
        return text, summary


class Body:
    def __init__(self, unit):
        self.unit = unit
        self.lines = []
        self.stack = []
        self.next_var = self.max_var = 0
        self.needs_stack = False
        self.serial = 0

    def temp(self, expression):
        symbol = f't{self.next_var}'
        self.next_var += 1
        self.max_var = max(self.max_var, self.next_var)
        self.lines.append(f'{symbol}={expression};')
        return symbol

    def pop(self):
        if self.stack:
            return self.stack.pop()
        self.needs_stack = True
        return self.temp('s.pop()')

    def flush(self):
        if self.stack:
            self.needs_stack = True
            for i in range(0, len(self.stack), 128):
                self.lines.append('s.push('+','.join(self.stack[i:i+128])+');')
            self.stack.clear()
        self.next_var = 0

    def args(self, count):
        if count.isdigit() and int(count) <= 256:
            return '['+','.join(self.pop() for _ in range(int(count)))+']'
        self.flush()
        self.needs_stack = True
        return f'a.args(s,{count})'

    def region(self, block):
        self.unit.total_blocks += 1
        self.serial += 1
        serial = self.serial
        pc = f'p{serial}'
        loop = f'loop{serial}'
        send = self.lines.append
        branch = {arg for addr,op,arg in block.instructions if op in (0x99,0x9d)}
        starts = {addr for addr,_,_ in block.instructions}
        bad = branch - starts - {block.end} - set(block.exits)
        if bad:
            raise CompileError(f'jump outside block near {block.start}: {bad}')
        if branch:
            send(f'let {pc}={block.start};')
            send(f'{loop}:while(true){{switch({pc}){{')
        for at,op,v in block.instructions:
            if branch and (at in branch or at == block.start):
                self.flush()
                if at != block.start:
                    self.unit.total_blocks += 1
                send(f'case {at}:')
            if op in BINARY:
                y,x = self.pop(), self.pop()
                self.stack.append(self.temp(BINARY[op].format(x=x,y=y)))
            elif op in UNARY:
                x = self.pop()
                self.stack.append(self.temp(UNARY[op].format(x=x)))
            elif op in (0x00, 0x3e, 0x2a):
                if op == 0x00:
                    send('return;')
                else:
                    send(('return ' if op==0x3e else 'throw ')+self.pop()+';')
                self.stack.clear()
                self.next_var = 0
            elif op in TRANSPORT:
                send(f'a.method(f.target,"{TRANSPORT[op]}",[]);')
            elif op == 0x09:
                send('a.stopSounds();')
            elif op == 0x17:
                self.pop()
            elif op in (0x1d,0x3c):
                val,key = self.pop(),self.pop()
                send(f'a.{"write" if op==0x1d else "local"}(f,{key},{val});')
            elif op in (0x23,0x4f):
                val,key,obj = self.pop(),self.pop(),self.pop()
                if op == 0x23:
                    send(f'a.prop(f,{obj},{key},{val});')
                else:
                    send(f'a.set({obj},{key},{val});')
            elif op == 0x26:
                send(f'a.trace({self.pop()});')
            elif op == 0x34:
                self.stack.append(self.temp('a.time()'))
            elif op in (0x3d,0x40,0x52,0x53):
                key = self.pop()
                obj = self.pop() if op in (0x52,0x53) else None
                args = self.args(self.pop())
                if op == 0x3d:
                    expr = f'a.invoke(f,{key},{args})'
                elif op == 0x40:
                    expr = f'a.make(a.read(f,{key}),{args})'
                elif op == 0x52:
                    expr = f'a.method({obj},{key},{args})'
                else:
                    expr = f'a.make(a.get({obj},{key}),{args})'
                self.stack.append(self.temp(expr))
            elif op == 0x41:
                send(f'a.local(f,{self.pop()},undefined,true);')
            elif op == 0x42:
                self.stack.append(self.temp(self.args(self.pop())))
            elif op == 0x43:
                count = self.pop()
                if count.isdigit() and int(count) <= 128:
                    pairs = []
                    for _ in range(int(count)):
                        val,key = self.pop(),self.pop()
                        pairs.extend([key,val])
                    expr = 'a.object(['+','.join(pairs)+'])'
                else:
                    self.flush()
                    self.needs_stack = True
                    expr = f'a.pairs(s,{count})'
                self.stack.append(self.temp(expr))
            elif op == 0x4c:
                x = self.pop()
                self.stack.extend((x,x))
            elif op == 0x4d:
                x,y = self.pop(),self.pop()
                self.stack.extend((x,y))
            elif op in (0x46,0x55):
                x = self.pop()
                self.flush()
                self.needs_stack = True
                expr = f'a.read(f,{x})' if op == 0x46 else x
                send(f'a.enumerate(s,{expr});')
            elif op in (0x81,0x8c):
                send(f'a.goto(f.target,{js(v)},false,0);')
            elif op == 0x87:
                x = self.pop()
                send(f'r[{v}]={x};')
                self.stack.append(x)
            elif op == 0x88:
                pass
            elif op in (0x8e,0x9b):
                name,registers,flags,params,inner = v
                fn = self.unit.function(inner)
                flat = [i for pair in params for i in pair]
                self.unit.functions.append(
                    f'const d{fn}=[{fn},{registers},{flags},{js(flat)},{at},{js(name)}];')
                expr = f'a.bind(f,d{fn})'
                if name:
                    send(f'a.local(f,{js(name)},{expr});')
                else:
                    self.stack.append(self.temp(expr))
            elif op == 0x8f:
                flags,catcher,parts = v
                self.flush()
                send('try{')
                self.region(parts[0])
                if flags & 1:
                    send('}catch(err){')
                    if flags & 4:
                        send(f'r[{catcher}]=err;')
                    else:
                        send(f'a.local(f,{js(catcher)},err);')
                    self.region(parts[1])
                if flags & 2:
                    send('}finally{')
                    self.region(parts[2])
                if not flags & 3:
                    raise CompileError(f'try without handler at {at}')
                send('}')
            elif op == 0x96:
                for x in v:
                    self.stack.append(self.temp(x) if x.startswith('r[') else x)
            elif op in (0x99,0x9d):
                test = self.pop() if op==0x9d else None
                self.flush()
                if test is not None:
                    send(f'if({test}){{')
                if v == block.end or v in block.exits:
                    send(f'break {loop};')
                else:
                    if v <= at:
                        send(f'a.loop({at});')
                    send(f'{pc}={v};continue {loop};')
                if test is not None:
                    send('}')
            elif op == 0x9f:
                play,skip = v
                send(f'a.goto(f.target,{self.pop()},{js(play)},{skip});')
            else:
                raise CompileError(f'unsupported action {op:#04x} at {at}')
        self.flush()
        if branch:
            send(f'}}break {loop};}}')


def translate(raw: bytes):
    emitter = Emitter()
    for at,data in action_records(raw):
        emitter.include(at,data)
    return emitter.render(sha256(raw).hexdigest())


def compile_file(source: Path, destination: Path):
    text,summary = translate(source.read_bytes())
    destination.parent.mkdir(parents=True,exist_ok=True)
    destination.write_text(text, encoding='utf-8')
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    print(json.dumps(compile_file(args.source,args.destination), indent=2))


if __name__ == '__main__':
    main()

