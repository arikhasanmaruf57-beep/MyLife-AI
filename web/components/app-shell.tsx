"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity,Bot,CalendarDays,CheckSquare,ChevronDown,Command,LayoutDashboard,Menu,Moon,NotebookPen,Search,Settings2,Sparkles,Bell,X,Wallet } from "lucide-react";
import { useState } from "react";
const groups=[{name:"WORKSPACE",items:[["/","Ringkasan",LayoutDashboard],["/finance","Keuangan",Wallet],["/calendar","Kalender",CalendarDays],["/tasks","Tugas",CheckSquare],["/notes","Catatan",NotebookPen]]},{name:"INTELLIGENCE",items:[["/assistant","AI Assistant",Bot],["/analytics","Analitik",Activity]]}];
const names:Record<string,string>={"/":"Ringkasan","/finance":"Keuangan","/calendar":"Kalender","/tasks":"Tugas","/notes":"Catatan","/assistant":"AI Assistant","/analytics":"Analitik","/settings":"Pengaturan"};
export function AppShell({children}:{children:React.ReactNode}) {
 const path=usePathname(); const [mobile,setMobile]=useState(false); const [dark,setDark]=useState(true);
 return <div className={dark?"app-root dark":"app-root"}>{mobile&&<button className="mobile-scrim" onClick={()=>setMobile(false)} aria-label="Tutup menu"/>}
 <aside className={mobile?"sidebar sidebar-open":"sidebar"}>
 <Link href="/" className="brand"><span className="brand-mark"><Command size={19}/></span><span><strong>mylife<span className="brand-ai">.ai</span></strong><small>PERSONAL LIFE OS</small></span><button className="icon-button sidebar-close" onClick={(e)=>{e.preventDefault();setMobile(false)}} aria-label="Tutup"><X size={18}/></button></Link>
 <button className="workspace-switch"><span className="workspace-avatar">A</span><span className="workspace-copy"><strong>Personal workspace</strong><small>Free plan</small></span><ChevronDown size={15}/></button>
 <div className="side-search"><Search size={15}/>Cari apa saja...<kbd>⌘ K</kbd></div>
 <nav className="side-nav">{groups.map(g=><div className="nav-group" key={g.name}><p className="nav-heading">{g.name}</p>{g.items.map(([href,label,Icon])=><Link key={href as string} href={href as string} onClick={()=>setMobile(false)} className={path===href?"nav-link active":"nav-link"}><Icon size={17}/><span>{label as string}</span>{href==="/assistant"&&<Sparkles className="nav-spark" size={13}/>}</Link>)}</div>)}</nav>
 <div className="sidebar-bottom"><div className="help-card"><strong>Butuh bantuan?</strong><p>Pelajari cara mengatur workspace-mu.</p><span>Jelajahi panduan ↗</span></div><Link href="/settings" className={path==="/settings"?"nav-link active":"nav-link"}><Settings2 size={17}/>Pengaturan</Link><div className="profile-row"><div className="profile-avatar">A</div><div className="profile-copy"><strong>Arik</strong><small>Personal account</small></div><span className="more-dots">···</span></div></div>
 </aside><main className="main-area"><header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={()=>setMobile(true)} aria-label="Buka menu"><Menu size={19}/></button><span className="breadcrumb-muted">Workspace</span><span className="breadcrumb-sep">/</span><strong>{names[path]||"Workspace"}</strong></div><div className="topbar-actions"><button className="global-search"><Search size={15}/><span>Cari...</span><kbd>⌘ K</kbd></button><button className="icon-button" aria-label="Notifikasi"><Bell size={18}/></button><button className="icon-button" onClick={()=>setDark(!dark)} aria-label="Ganti tema"><Moon size={18}/></button><div className="top-avatar">A</div></div></header><div className="page-content">{children}</div></main></div>;
}
