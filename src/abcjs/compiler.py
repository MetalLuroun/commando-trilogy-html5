"""Static compiler for the AS3 programs in the supplied collection.

Generate JavaScript basic blocks. Stack positions and branch destinations are
validated here; no opcodes or bytecode decoder go to the browser.
"""
import math,json,re
from collections import deque, Counter
from .reader import ABCFile
from .decode import decode
def j(value):return json.dumps(value,ensure_ascii=True,separators=(',',':'))
def literal(q,item):
    if item is None: return 'undefined'
    i,k=item
    if k==0:return 'undefined'
    if k==0x0a:return 'false'
    if k==0x0b:return 'true'
    if k==0x0c:return 'null'
    if k==1:return j(q.strings[i])
    if k==3:return str(q.ints[i])
    if k==4:return str(q.uints[i])
    if k==6:return j(q.doubles[i]) if i else 'NaN'
    if k in [5,8,0x16,0x17,0x18,0x19,0x1a]:return j(q.namespaces[i][1])
    raise ValueError((i,k))

def short(q,i):
    n=q.multinames[i]
    if n[0]=='QName':
        space=q.namespaces[n[1]][1]
        return (space+'::' if '/private:' in space else '')+q.strings[n[2]]
    if n[0] in ('Multiname','RTQName'):return q.strings[n[1]]
    return q.mn_str(i)
def extra(q,i):
    return {'MultinameL':1,'RTQNameL':2,'RTQName':1}.get(q.multinames[i][0],0)
def traits(q,table):
    rows=[]
    for t in table:
        name=short(q,t['mn'])
        k=t['kind']
        if k in (0,6):
            val=literal(q,t.get('value')) if t.get('value') else None
            row=[name,k,t['slot_id'],t['type'],val]
            ns=q.multinames[t['mn']]
            if ns[0]=='QName' and q.namespaces[ns[1]]!=(22,''):row.append(1)
            rows.append(row)
        elif k in (1,2,3,5):rows.append([name,k,t['method']])
        elif k==4:rows.append([name,k,t['classi']])
        else:raise ValueError(k)
    return rows

IF={'iflt':'<','ifle':'<=','ifgt':'>','ifge':'>=','ifeq':'==','ifne':'!=','ifstricteq':'===','ifstrictne':'!==','ifnlt':'!<','ifnle':'!<=','ifngt':'!>','ifnge':'!>='}
BIN={'lessthan':'<','lessequals':'<=','greaterthan':'>','greaterequals':'>=','equals':'==','strictequals':'===','add':'+','subtract':'-','multiply':'*','divide':'/','modulo':'%','bitand':'&','bitor':'|','bitxor':'^','lshift':'<<','rshift':'>>','urshift':'>>>','in':'in','add_i':'+','subtract_i':'-','multiply_i':'*'}
UNARY={'negate':'-{}','not':'!{}','bitnot':'~{}','convert_i':'{}|0','convert_u':'{}>>>0','convert_d':'+{}','convert_b':'!!{}','convert_s':'String({})','coerce_s':'{}==null?null:String({})','typeof':'u.type({})','increment':'(+{})+1','decrement':'(+{})-1','increment_i':'({}+1)|0','decrement_i':'({}-1)|0','negate_i':'-{}|0'}
NOOP={'nop','label','debug','debugfile','debugline','coerce_a','checkfilter','convert_o','bkptline'}
CONST={'pushtrue':'true','pushfalse':'false','pushnan':'NaN','pushnull':'null','pushundefined':'undefined','getglobalscope':'G'}
def convert(t,v):
    if t=='int':return '('+v+'|0)'
    if t=='uint':return '('+v+'>>>0)'
    if t=='Number':return '(+'+v+')'
    if t=='String':return '('+v+'==null?null:String('+v+'))'
    if t=='Boolean':return '!!'+v
    return v
def gen(q,idx,body):
    method=q.methods[idx]
    inst=list(decode(body['code']))
    if not inst:return 'function(){}'
    preds={0:0}
    labels={0}
    regions=body['regions']
    for begin,end,target,kind,key in regions:
        labels.add(target);preds[target]=1
    for pc,op,a in inst:
        if op=='jump' or op.startswith('if'):labels.add(a[0])
        if op=='lookupswitch':labels.update(a[0])
    loop=len(labels)>1 or any(op.startswith('if') or op in ['jump','lookupswitch'] for _,op,_ in inst)
    lines={}; sizes={}
    getlocal=lambda i:'l'+str(i)
    stack=lambda i:'s'+str(i)
    w=[]
    w.append('function f%d(C,Q,l0,a){'%idx)
    loc=['l'+str(i) for i in range(1,body['locals'])]
    params=len(method['params'])
    defaults=method['defaults']
    for k,t in enumerate(method['params']):
        v='a[%s]'%k
        if k>=params-len(defaults):
            v='(a.length>'+str(k)+'?'+v+':'+literal(q,defaults[k-params])+')'
        loc[k]+='='+convert(q.mn_str(t),v)
    if method['flags']&1:loc[params]+='=a'
    if method['flags']&4:loc[params]+='=a.slice('+str(params)+')'
    # C3 SuperObject 2203 uses a transient dup beyond the declared peak.
    # Size the temporaries from verified data flow, not only the annotation.
    w.append('@stack@')
    loc.append('z')
    if loop:loc+=['pc=0']
    if regions:loc+=['at=0']
    # Leaf methods still evaluate all scope operands, but no code sees
    # the transient scope chain unless it reads or captures that chain.
    # Keep the full path for handlers (including their unwind depth).
    ops={op for _,op,_ in inst}
    scope=bool(regions or ops.intersection((
        'getscopeobject','getouterscope','getlex','findproperty','findpropstrict',
        'finddef','newclass','newfunction','callstatic')))
    if regions or (scope and ops.intersection(('pushscope','pushwith','popscope','getscopeobject'))):
        w.append('const b=Q.length;Q=Q.slice();')
    w.append('let '+','.join(loc)+';')
    if regions:w.append('for(;;)try{')
    if loop:w.append('for(;;){switch(pc){')
    pos={pc:k for k,(pc,_,_) in enumerate(inst)}
    pending=deque(preds)
    def mark(to,size):
        if to in preds:
            if preds[to]!=size:raise ValueError(('stack conflict',idx,to,preds[to],size))
        else:
            if to not in pos:raise ValueError(('missing branch',idx,to))
            preds[to]=size;pending.append(to)
    def one(pc,op,a,depth):
        code=[]
        stop=False
        def write(s):code.append(s+';')
        def push(expr):
            nonlocal depth
            write(stack(depth)+'='+expr)
            depth+=1
        def pop():
            nonlocal depth
            depth-=1
            if depth<0:raise ValueError(('underflow',idx,pc,op))
            return stack(depth)
        def name(i):
            ext=extra(q,i)
            if not ext:return j(short(q,i))
            key=pop() if q.multinames[i][0] in ('RTQNameL','MultinameL') else j(short(q,i))
            if q.multinames[i][0] in ('RTQNameL','RTQName'):key=pop()+"+'::'+"+key
            return key
        def args(n):return '['+','.join(reversed([pop() for _ in range(n)]))+']'
        def branch(t):
            mark(t,depth)
            return 'pc='+str(t)+';'+('u.guard();' if t<=pc else '')+'continue'
        x=a[0] if a else 0
        if op in NOOP:pass
        elif op in CONST:push(CONST[op])
        elif op in ('pushshort','pushbyte'):push(str(x))
        elif op in ('pushdouble','pushint','pushuint','pushstring','pushnamespace'):
            push(literal(q,(x,{'pushdouble':6,'pushint':3,'pushuint':4,'pushstring':1,'pushnamespace':8}[op])))
        elif op.startswith('getlocal'):push(getlocal(x if a else int(op[-1])))
        elif op.startswith('setlocal'):write(getlocal(x if a else int(op[-1]))+'='+pop())
        elif op=='kill':write(getlocal(x)+'=undefined')
        elif op in ('inclocal','declocal','inclocal_i','declocal_i'):
            v=getlocal(x);sign='+' if op.startswith('in') else '-'
            write(v+'=(+'+v+sign+'1)'+('|0' if op.endswith('_i') else ''))
        elif op=='pop':pop()
        elif op=='dup':push(stack(depth-1))
        elif op=='swap':
            b1=stack(depth-1);b2=stack(depth-2)
            write('z='+b1+';'+b1+'='+b2+';'+b2+'=z')
        elif op in ('pushscope','pushwith'):
            value=pop()
            if scope:write('Q.push('+value+')')
        elif op=='popscope':
            if scope:write('Q.pop()')
        elif op=='getscopeobject':push('Q[b+'+str(x)+']')
        elif op=='getouterscope':push('Q['+str(x)+']')
        elif op in ('getlex','findproperty','findpropstrict','finddef'):
            access='u.lex' if op=='getlex' else 'u.find'
            key=name(x)
            push(access+'(Q,C,'+j(q.mn_str(x))+','+key+')')
        elif op in ('getproperty','getsuper','getdescendants'):
            key=name(x);receiver=pop()
            fn='u.superGet(C,' if op=='getsuper' else ('u.desc(' if op=='getdescendants' else 'g(')
            push(fn+receiver+','+key+')')
        elif op in ('setproperty','initproperty','setsuper'):
            value=pop();key=name(x);receiver=pop()
            write(('u.superSet(C,' if op=='setsuper' else 's(')+receiver+','+key+','+value+')')
        elif op=='deleteproperty':
            key=name(x);push('u.del('+pop()+','+key+')')
        elif op in ('getslot','getglobalslot'):
            v=pop() if op=='getslot' else 'G';push('u.slot('+v+','+str(x)+')')
        elif op in ('setslot','setglobalslot'):
            value=pop();v=pop() if op=='setslot' else 'G'
            write('u.slot('+v+','+str(x)+','+value+')')
        elif op=='newarray':push(args(x))
        elif op=='newobject':
            expr=args(x*2)
            push('u.obj('+expr+')' if x else '{}')
        elif op=='newactivation':push('u.activate('+str(idx)+')')
        elif op=='newfunction':push('u.closure('+str(x)+',C,Q)')
        elif op=='newclass':push('u.define('+str(x)+','+pop()+',Q)')
        elif op=='newcatch':
            key=regions[x][4]
            push('u.catcher('+j(short(q,key) if key else 'error')+')')
        elif op=='constructsuper':arg=args(x);write('u.parent(C,'+pop()+','+arg+')')
        elif op=='construct':
            arg=args(x);push('u.create('+pop()+','+arg+')')
        elif op=='applytype':
            arg=args(x);push('u.generic('+pop()+','+arg+')')
        elif op in ('call','callstatic'):
            arg=args(a[-1]);receiver=pop()
            fn=pop() if op=='call' else 'u.closure('+str(x)+',C,Q)'
            push('u.invoke('+fn+','+receiver+','+arg+')')
        elif op in ('callproperty','callpropvoid','callproplex','constructprop','callsuper','callsupervoid'):
            arg=args(a[-1]);key=name(x);receiver=pop()
            if op=='constructprop':expr='u.create(g('+receiver+','+key+'),'+arg+')'
            elif op.startswith('callsuper'):expr='u.superCall(C,'+receiver+','+key+','+arg+')'
            else:expr='call('+receiver+','+key+','+arg+')'
            (write if op.endswith('void') else push)(expr)
        elif op=='hasnext2':
            obj,index=map(getlocal,a)
            write('z=u.iter('+obj+','+index+')')
            write(obj+'=z[0]');write(index+'=z[1]');push('!!'+index)
        elif op in ('nextname','nextvalue','hasnext'):
            n=pop();obj=pop()
            push('u.'+op+'('+obj+','+n+')')
        elif op in BIN:
            r=pop();l=pop()
            v=l+' '+BIN[op]+' '+r
            if op.endswith('_i'):v='('+v+')|0'
            push(v)
        elif op in UNARY:push(UNARY[op].replace('{}',pop()))
        elif op=='coerce':
            t=q.mn_str(x)
            v=pop()
            push(convert(t,v))
        elif op in ('astype','astypelate','istype','istypelate'):
            cls=pop() if op.endswith('late') else 'u.resolve('+j(q.mn_str(x))+')'
            push('u.'+op[:2]+'('+pop()+','+cls+')')
        elif op in IF:
            r=pop();l=pop();sign=IF[op];neg=op.startswith('ifn') and op!='ifne'
            test=l+' '+(sign[1:] if neg else sign)+' '+r
            if neg:test='!('+test+')'
            write('if('+test+'){'+branch(x)+'}')
        elif op in ('iftrue','iffalse'):
            value=pop()
            write('if('+('!' if op=='iffalse' else '')+value+'){'+branch(x)+'}')
        elif op=='jump':
            write(branch(x));stop=True
        elif op=='lookupswitch':
            n=pop()
            for t in x:mark(t,depth)
            write('pc='+j(x[1:])+'['+n+']??'+str(x[0])+';u.guard();continue')
            stop=True
        elif op in ('returnvalue','returnvoid','throw'):
            write('return' if op=='returnvoid' else ('throw ' if op=='throw' else 'return ')+pop())
            stop=True
        else:raise ValueError(('unsupported',idx,pc,op))
        if depth>max(4096,body['max_stack']):raise ValueError(('overflow',idx,pc,op,depth,body['max_stack']))
        return ''.join(code),depth,stop
    while pending:
        pc=pending.popleft()
        if pc in lines:continue
        i=pos[pc];depth=preds[pc]
        while i<len(inst):
            pc,op,a=inst[i]
            if pc in lines:
                if sizes[pc]!=depth:raise ValueError(('bad merge',idx,pc))
                break
            if pc in preds and preds[pc]!=depth:raise ValueError(('invalid depth',idx,pc))
            sizes[pc]=depth
            line,depth,stop=one(pc,op,a,depth)
            lines[pc]=line
            if stop:break
            i+=1
    for pc,op,a in inst:
        if pc not in lines:continue
        if loop and pc in labels:w.append('case '+str(pc)+':')
        if regions:w.append('at='+str(pc)+';')
        if lines[pc]:w.append(lines[pc])
    if loop:w.append('default:throw Error("unknown branch in '+str(idx)+'")}}')
    if regions:
        w.append('}catch(error){')
        for begin,end,target,kind,_ in regions:
            test='at>='+str(begin)+'&&at<'+str(end)
            if kind:test+='&&u.is(error,u.resolve('+j(q.mn_str(kind))+'))'
            w.append('if('+test+'){Q.length=b;pc='+str(target)+';s0=error;continue}')
        w.append('throw error}')
    w.append('}')
    peak=max([1,*sizes.values()])+1
    return ''.join(w).replace('@stack@','let '+','.join(map(stack,range(peak)))+';',1)

def emit(q,*,title='program',modifiers=None):
    # Optional changes to our mod are applied to the decoded source model
    # before this step; the resulting functions retain stable method numbers.
    classes=[]
    for i,(ins,c) in enumerate(zip(q.instances,q.classes)):
        classes.append(dict(name=ins['name'],base=ins['super'],flags=ins['flags'],
            implements=ins['ifaces'],init=ins['iinit'],setup=c['cinit'],fields=traits(q,ins['traits']),statics=traits(q,c['traits'])))
    scripts=[dict(init=s['init'],traits=traits(q,s['traits'])) for s in q.scripts]
    frames={m:traits(q,b['traits']) for m,b in q.bodies.items() if b['traits']}
    spec=dict(title=title,classes=classes,scripts=scripts,activations=frames)
    f=['// Generated offline from the personal source supplied for this build.',
       'export default function program(u){','const G=u.global,g=u.get,s=u.set,call=u.call;',
       'return {spec:'+j(spec)+',functions:[']
    mouse_init={t['method'] for d,cl in zip(q.instances,q.classes) if d['name']=='ru.etcs.ui.GlobalMouse' for t in cl['traits'] if t['name']=='init'}
    for m in q.methods:
        idx=m['idx']
        # Replace the desktop-only embedded mouse helper with the stage
        # dispatcher. No legacy byte arrays are decoded or executed.
        if idx in mouse_init:
            f.append('function mouse(C,Q,receiver){if(!C.initialized){C.dispatcher=u.domain.host.stage;C.initialized=true}},')
            continue
        if idx not in q.bodies:f.append('null,');continue
        try:source=gen(q,idx,q.bodies[idx])
        except Exception:
            print('compiling',title,idx,m['name'],flush=True)
            raise
        f.append(source+',')
    f.append(']}}')
    return '\n'.join(f)+'\n'
