// The standalone client consumes plain ES modules on macOS and Windows.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const src=new URL('coop-rules.ts',import.meta.url),out=new URL('../web/shared/rules.js',import.meta.url)
const code='// Generated from src/coop-rules.ts with src/rules.mjs.\n'+
  stripTypeScriptTypes(readFileSync(src,'utf8'),{mode:'strip'}).replace(/[ \t]+(?=\n)/g,'')
if(!existsSync(out)||readFileSync(out,'utf8')!==code){
 if(process.argv.includes('--check'))throw Error('Regenerate co-op rules')
 writeFileSync(out,code)
}
