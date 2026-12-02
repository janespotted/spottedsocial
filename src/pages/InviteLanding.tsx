import { useEffect } from 'react';
import { useParams } from 'react-router-dom';

export default function InviteLanding() {
  const { code = '' } = useParams<{ code: string }>();
  const destination = `/shared-profile.html?code=${encodeURIComponent(code)}`;
  useEffect(() => { window.location.replace(destination); }, [destination]);
  return <main style={{minHeight:'100vh',background:'#110a24',color:'#fff',padding:32}}><a href={destination} style={{color:'#d4ff00'}}>Open this Spotted profile</a></main>;
}
