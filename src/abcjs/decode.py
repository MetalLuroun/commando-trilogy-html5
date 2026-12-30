"""Disassemble once, while generating the browser source."""
from .reader import ABCReader
from .opcodes import OPCODES

def decode(code):
    r=ABCReader(code)
    while r.pos<len(code):
        start=r.pos
        op=r.u8()
        if op not in OPCODES:raise ValueError((start,hex(op)))
        name,how=OPCODES[op]
        args=[]
        for t in how:
            if t=='s24': v=r.s24()+r.pos
            elif t=='switch':
                v=[start+r.s24()]
                v.extend(start+r.s24() for _ in range(1+r.u30()))
            elif t=='u8':v=r.u8()
            elif t=='s8':v=(r.u8()+128)%256-128
            else:v=r.u30()
            args.append(v)
        if name=='pushshort':args[0]=(args[0]+32768)%65536-32768
        yield start,name,args
    assert r.pos==len(code)
