// Temporary loopback proxy only. No system certificate installation.
import {createServer} from 'node:https'
import {request} from 'node:http'
import {createHash,X509Certificate} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {once} from 'node:events'
import {join} from 'node:path'
import assert from 'node:assert/strict'

export async function proxyTest(dir,env){
  const certFile=join(dir,'loopback.pem'),keyFile=join(dir,'loopback.key')
  execFileSync(process.env.OPENSSL||'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyFile,'-out',certFile],{stdio:'pipe'})
  const cert=readFileSync(certFile)
  const publicKey=new X509Certificate(cert).publicKey.export({type:'spki',format:'der'})
  writeFileSync(join(dir,'peer.txt'),createHash('sha256').update(publicKey).digest('base64'))
  const proxy=createServer({cert,key:readFileSync(keyFile)},(req,res)=>{
    const upstream=request({hostname:'127.0.0.1',port:4347,path:req.url,headers:req.headers,method:req.method},reply=>{
      res.writeHead(reply.statusCode,reply.headers)
      reply.pipe(res)
    })
    upstream.on('error',()=>res.writeHead(502).end())
    req.pipe(upstream)
  })
  proxy.listen(4349,'127.0.0.1')
  await once(proxy,'listening')
  env.NODE_EXTRA_CA_CERTS=certFile
  return proxy
}

export async function checkMember(dir,env){
  const {spawn}=await import('node:child_process')
  for(const [port,expected] of [[4348,0],[4346,1]]){
    const proc=spawn(process.execPath,['scripts/check.mjs',join(dir,'members/lin.local.json'),'http://127.0.0.1:'+port],
      {env,windowsHide:true,stdio:['ignore','pipe','pipe']})
    let output=''
    proc.stdout.on('data',b=>output+=b)
    proc.stderr.on('data',b=>output+=b)
    assert.equal((await once(proc,'exit'))[0],expected,output)
    assert.match(output,expected?/parents/:/Agent身份匹配/)
  }
  console.log('PASS TLS, both credentials, allowed parent and refused parent')
}
