import React, {useEffect,useState} from 'react'
import {getSignedProofUrl} from '../services/StorageService'

export function ProofImage({value,alt='Collection proof',...props}) {
  const [url,setUrl]=useState(null)
  const [error,setError]=useState(false)
  useEffect(()=>{
    let active=true
    async function load(){
      setError(false)
      try { const result=await getSignedProofUrl(value);if(active)setUrl(result) }
      catch {if(active){setUrl(null);setError(true)}}
    }
    setUrl(null);if(value)load()
    const timer=setInterval(load,240000)
    return()=>{active=false;clearInterval(timer)}
  },[value])
  if(error)return <p role="alert">Proof photo is unavailable.</p>
  if(!url)return <p>Loading photo…</p>
  return <img src={url} alt={alt} {...props} onError={()=>setError(true)}/>
}
