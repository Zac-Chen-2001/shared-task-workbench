import {isIPv4} from 'node:net'

export function privateIP(ip){
  if(!isIPv4(ip))return false
  const [a,b]=ip.split('.').map(Number)
  return a===10 || (a===172 && b>=16 && b<=31) || (a===192 && b===168)
}

// Only a literal private IPv4 address may opt into the unencrypted intranet pilot.
export function transport(origin,allowPrivateHttp=false){
  if(!URL.canParse(origin))throw Error('无效的工作台地址')
  const u=new URL(origin)
  if(u.origin!==origin)throw Error('服务地址只允许协议、主机和端口')
  if(u.protocol==='https:')return 'https'
  if(u.protocol==='http:'){
    if(u.hostname==='127.0.0.1')return 'loopback'
    if(allowPrivateHttp===true && privateIP(u.hostname))return 'private-http'
  }
  throw Error('需要 HTTPS、回环地址或显式启用的内网 IPv4 HTTP 试用配置')
}

export function binding({origin,port,allowPrivateHttp,clients}){
  const mode=transport(origin,allowPrivateHttp)
  const u=new URL(origin)
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('无效的服务端口')
  if(mode!=='private-http')return {host:'127.0.0.1',accepts:()=>true}
  if(Number(u.port||80)!==port)throw Error('内网直连端口与服务地址不一致')
  if(!Array.isArray(clients)||!clients.length||!clients.every(privateIP)){
    throw Error('内网 HTTP 试用须明确列出获准访问的办公电脑私有 IPv4，不能使用通配或公网地址')
  }
  const allowed=new Set([...clients,u.hostname])
  return {host:u.hostname,accepts:ip=>allowed.has(ip)}
}
