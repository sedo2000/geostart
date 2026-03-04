/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Shield, 
  Globe, 
  Map as MapIcon, 
  Image as ImageIcon, 
  Video, 
  Mic, 
  History, 
  Settings, 
  LogOut, 
  Search, 
  Send, 
  Loader2, 
  ChevronRight, 
  Layers, 
  Zap, 
  BarChart3,
  FileText,
  Plus,
  Trash2,
  Volume2,
  Download,
  Key
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, signInWithGoogle, logout, db } from './firebase';
import { useAuthState } from 'react-firebase-hooks/auth';
import { collection, query, where, orderBy, onSnapshot, addDoc, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import Markdown from 'react-markdown';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import * as gemini from './services/gemini';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Types ---
type Tab = 'dashboard' | 'analysis' | 'intelligence' | 'media' | 'history' | 'settings';

interface AnalysisEntry {
  id: string;
  title: string;
  content: string;
  createdAt: any;
  type: 'report' | 'chat';
  tags?: string[];
}

interface MediaEntry {
  id: string;
  assetUrl: string;
  prompt: string;
  type: 'image' | 'video' | 'audio';
  createdAt: any;
}

// --- Components ---

const SidebarItem = ({ icon: Icon, label, active, onClick }: { icon: any, label: string, active: boolean, onClick: () => void }) => (
  <button
    onClick={onClick}
    className={cn(
      "flex items-center w-full gap-3 px-4 py-3 text-sm font-medium transition-all duration-200 group",
      active 
        ? "bg-zinc-900 text-white border-r-2 border-emerald-500" 
        : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
    )}
  >
    <Icon size={18} className={cn(active ? "text-emerald-500" : "group-hover:text-zinc-200")} />
    <span>{label}</span>
  </button>
);

const Card = ({ children, className, title }: { children: React.ReactNode, className?: string, title?: string }) => (
  <div className={cn("bg-zinc-900/50 border border-zinc-800 rounded-lg overflow-hidden", className)}>
    {title && (
      <div className="px-4 py-2 border-bottom border-zinc-800 bg-zinc-900/80 flex items-center justify-between">
        <h3 className="text-xs font-mono uppercase tracking-wider text-zinc-500 italic">{title}</h3>
        <div className="flex gap-1">
          <div className="w-1.5 h-1.5 rounded-full bg-zinc-700" />
          <div className="w-1.5 h-1.5 rounded-full bg-zinc-700" />
        </div>
      </div>
    )}
    <div className="p-4">{children}</div>
  </div>
);

// --- Error Boundary ---
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, error: any }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black flex items-center justify-center p-6 text-center">
          <div className="max-w-md space-y-4">
            <Shield className="text-red-500 mx-auto" size={48} />
            <h1 className="text-xl font-bold text-white uppercase tracking-widest">System Failure</h1>
            <p className="text-zinc-500 text-xs font-mono">
              {this.state.error?.message || "An unexpected security breach or system error has occurred."}
            </p>
            <button 
              onClick={() => window.location.reload()}
              className="px-6 py-2 bg-zinc-900 border border-zinc-800 text-white text-xs rounded-lg hover:bg-zinc-800"
            >
              Reboot System
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}

function AppContent() {
  const [user, loading] = useAuthState(auth);
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [analyses, setAnalyses] = useState<AnalysisEntry[]>([]);
  const [media, setMedia] = useState<MediaEntry[]>([]);
  const [apiKeySelected, setApiKeySelected] = useState(false);
  const [isApiKeyChecking, setIsApiKeyChecking] = useState(true);

  // Analysis State
  const [queryInput, setQueryInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [currentAnalysis, setCurrentAnalysis] = useState<string | null>(null);

  // Media State
  const [mediaPrompt, setMediaPrompt] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [imageSize, setImageSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [isGeneratingMedia, setIsGeneratingMedia] = useState(false);
  const [generatedMediaUrl, setGeneratedMediaUrl] = useState<string | null>(null);

  useEffect(() => {
    const checkKey = async () => {
      if (window.aistudio?.hasSelectedApiKey) {
        const hasKey = await window.aistudio.hasSelectedApiKey();
        setApiKeySelected(hasKey);
      }
      setIsApiKeyChecking(false);
    };
    checkKey();
  }, []);

  useEffect(() => {
    if (!user) return;

    const qAnalyses = query(
      collection(db, 'analyses'),
      where('uid', '==', user.uid),
      orderBy('createdAt', 'desc')
    );
    const unsubAnalyses = onSnapshot(qAnalyses, (snapshot) => {
      setAnalyses(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as AnalysisEntry)));
    });

    const qMedia = query(
      collection(db, 'media'),
      where('uid', '==', user.uid),
      orderBy('createdAt', 'desc')
    );
    const unsubMedia = onSnapshot(qMedia, (snapshot) => {
      setMedia(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as MediaEntry)));
    });

    return () => {
      unsubAnalyses();
      unsubMedia();
    };
  }, [user]);

  const handleOpenKeySelector = async () => {
    if (window.aistudio?.openSelectKey) {
      await window.aistudio.openSelectKey();
      setApiKeySelected(true);
    }
  };

  const [userLocation, setUserLocation] = useState<{ lat: number, lng: number } | undefined>(undefined);

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((position) => {
        setUserLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude
        });
      });
    }
  }, []);

  const handleRunAnalysis = async () => {
    if (!queryInput.trim() || !user) return;
    setIsAnalyzing(true);
    setCurrentAnalysis(null);
    try {
      const result = await gemini.analyzeGeopoliticalQuery(queryInput);
      setCurrentAnalysis(result);
      await addDoc(collection(db, 'analyses'), {
        uid: user.uid,
        title: queryInput.slice(0, 50) + (queryInput.length > 50 ? '...' : ''),
        content: result,
        createdAt: new Date().toISOString(),
        type: 'report'
      });
    } catch (error) {
      console.error(error);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleGenerateMedia = async () => {
    if (!mediaPrompt.trim() || !user) return;
    setIsGeneratingMedia(true);
    setGeneratedMediaUrl(null);
    try {
      let url = '';
      if (mediaType === 'image') {
        url = await gemini.generateImage(mediaPrompt, imageSize, aspectRatio);
      } else {
        if (!apiKeySelected) {
          await handleOpenKeySelector();
        }
        url = await gemini.generateVideo(mediaPrompt, aspectRatio as any, process.env.API_KEY || '');
      }
      setGeneratedMediaUrl(url);
      await addDoc(collection(db, 'media'), {
        uid: user.uid,
        assetUrl: url,
        prompt: mediaPrompt,
        type: mediaType,
        createdAt: new Date().toISOString()
      });
    } catch (error) {
      console.error(error);
    } finally {
      setIsGeneratingMedia(false);
    }
  };

  if (loading || isApiKeyChecking) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-black text-white">
        <Loader2 className="animate-spin text-emerald-500" size={48} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-black text-white p-6">
        <div className="max-w-md w-full text-center space-y-8">
          <div className="flex justify-center">
            <div className="w-20 h-20 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex items-center justify-center">
              <Shield className="text-emerald-500" size={40} />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tighter">GEOSTRAT ANALYST</h1>
            <p className="text-zinc-400 text-sm font-mono uppercase tracking-widest">Strategic Intelligence Platform</p>
          </div>
          <button
            onClick={signInWithGoogle}
            className="w-full py-4 bg-white text-black font-bold rounded-xl hover:bg-zinc-200 transition-all flex items-center justify-center gap-3"
          >
            <Globe size={20} />
            Initialize Secure Session
          </button>
          <p className="text-xs text-zinc-600">Restricted access. Authorized personnel only.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-black text-zinc-200 font-sans selection:bg-emerald-500/30">
      {/* Sidebar */}
      <aside className="w-64 border-r border-zinc-800 flex flex-col bg-zinc-950">
        <div className="p-6 flex items-center gap-3 border-b border-zinc-800">
          <Shield className="text-emerald-500" size={24} />
          <span className="font-bold tracking-tight text-white">GEOSTRAT</span>
        </div>
        
        <nav className="flex-1 py-4">
          <SidebarItem icon={Layers} label="Command Center" active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} />
          <SidebarItem icon={BarChart3} label="Strategic Analysis" active={activeTab === 'analysis'} onClick={() => setActiveTab('analysis')} />
          <SidebarItem icon={Globe} label="Intelligence Search" active={activeTab === 'intelligence'} onClick={() => setActiveTab('intelligence')} />
          <SidebarItem icon={ImageIcon} label="Media Intelligence" active={activeTab === 'media'} onClick={() => setActiveTab('media')} />
          <SidebarItem icon={History} label="Intelligence Logs" active={activeTab === 'history'} onClick={() => setActiveTab('history')} />
        </nav>

        <div className="p-4 border-t border-zinc-800 space-y-4">
          <div className="flex items-center gap-3 px-2">
            <img src={user.photoURL || ''} alt="" className="w-8 h-8 rounded-full border border-zinc-700" referrerPolicy="no-referrer" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white truncate">{user.displayName}</p>
              <p className="text-[10px] text-zinc-500 truncate">{user.email}</p>
            </div>
          </div>
          <button 
            onClick={logout}
            className="flex items-center gap-2 w-full px-3 py-2 text-xs font-medium text-zinc-500 hover:text-white hover:bg-zinc-900 rounded-lg transition-all"
          >
            <LogOut size={14} />
            Terminate Session
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto bg-zinc-950">
        <header className="h-16 border-b border-zinc-800 flex items-center justify-between px-8 bg-zinc-950/50 backdrop-blur-md sticky top-0 z-10">
          <div className="flex items-center gap-4">
            <h2 className="text-sm font-mono uppercase tracking-widest text-zinc-400">
              {activeTab === 'dashboard' && "System Overview"}
              {activeTab === 'analysis' && "Predictive Modeling Engine"}
              {activeTab === 'intelligence' && "Grounding & Reconnaissance"}
              {activeTab === 'media' && "Visual Intelligence Lab"}
              {activeTab === 'history' && "Archived Intelligence"}
            </h2>
          </div>
          <div className="flex items-center gap-4">
            {!apiKeySelected && (
              <button 
                onClick={handleOpenKeySelector}
                className="flex items-center gap-2 px-3 py-1.5 bg-amber-500/10 border border-amber-500/30 text-amber-500 text-[10px] font-bold uppercase tracking-tighter rounded-full hover:bg-amber-500/20 transition-all"
              >
                <Key size={12} />
                Restricted Key Required
              </button>
            )}
            <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-[10px] font-bold uppercase tracking-tighter rounded-full">
              <Zap size={12} fill="currentColor" />
              System Online
            </div>
          </div>
        </header>

        <div className="p-8 max-w-6xl mx-auto">
          <AnimatePresence mode="wait">
            {activeTab === 'dashboard' && (
              <motion.div 
                key="dashboard"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="grid grid-cols-1 md:grid-cols-3 gap-6"
              >
                <Card title="Recent Intelligence" className="md:col-span-2">
                  <div className="space-y-4">
                    {analyses.slice(0, 3).map(analysis => (
                      <div key={analysis.id} className="p-4 bg-zinc-900 rounded-lg border border-zinc-800 hover:border-emerald-500/50 transition-all cursor-pointer group">
                        <div className="flex justify-between items-start mb-2">
                          <h4 className="text-sm font-bold text-white group-hover:text-emerald-400">{analysis.title}</h4>
                          <span className="text-[10px] font-mono text-zinc-500">{new Date(analysis.createdAt).toLocaleDateString()}</span>
                        </div>
                        <p className="text-xs text-zinc-400 line-clamp-2">{analysis.content}</p>
                      </div>
                    ))}
                    {analyses.length === 0 && <p className="text-sm text-zinc-500 italic">No intelligence logs found.</p>}
                  </div>
                </Card>

                <Card title="System Status">
                  <div className="space-y-6">
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px] font-mono uppercase text-zinc-500">
                        <span>Neural Load</span>
                        <span>42%</span>
                      </div>
                      <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 w-[42%]" />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px] font-mono uppercase text-zinc-500">
                        <span>Grounding Sync</span>
                        <span>Active</span>
                      </div>
                      <div className="flex gap-1">
                        {[...Array(12)].map((_, i) => (
                          <div key={i} className={cn("h-4 w-1 rounded-sm", i < 8 ? "bg-emerald-500/50" : "bg-zinc-800")} />
                        ))}
                      </div>
                    </div>
                    <div className="pt-4 border-t border-zinc-800">
                      <p className="text-[10px] font-mono text-zinc-500 leading-relaxed">
                        GEOSTRAT OS v4.2.0<br/>
                        KERNEL: GEMINI-3.1-PRO<br/>
                        UPTIME: 142:12:05<br/>
                        ENCRYPTION: AES-256-GCM
                      </p>
                    </div>
                  </div>
                </Card>

                <Card title="Quick Actions" className="md:col-span-3">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <button onClick={() => setActiveTab('analysis')} className="p-4 bg-zinc-900 border border-zinc-800 rounded-lg hover:bg-emerald-500/10 hover:border-emerald-500/50 transition-all flex flex-col items-center gap-2">
                      <BarChart3 className="text-emerald-500" />
                      <span className="text-xs font-bold">New Analysis</span>
                    </button>
                    <button onClick={() => setActiveTab('media')} className="p-4 bg-zinc-900 border border-zinc-800 rounded-lg hover:bg-emerald-500/10 hover:border-emerald-500/50 transition-all flex flex-col items-center gap-2">
                      <ImageIcon className="text-emerald-500" />
                      <span className="text-xs font-bold">Generate Asset</span>
                    </button>
                    <button onClick={() => setActiveTab('intelligence')} className="p-4 bg-zinc-900 border border-zinc-800 rounded-lg hover:bg-emerald-500/10 hover:border-emerald-500/50 transition-all flex flex-col items-center gap-2">
                      <Globe className="text-emerald-500" />
                      <span className="text-xs font-bold">Global Search</span>
                    </button>
                    <button onClick={() => setActiveTab('intelligence')} className="p-4 bg-zinc-900 border border-zinc-800 rounded-lg hover:bg-emerald-500/10 hover:border-emerald-500/50 transition-all flex flex-col items-center gap-2">
                      <MapIcon className="text-emerald-500" />
                      <span className="text-xs font-bold">Map Intel</span>
                    </button>
                  </div>
                </Card>
              </motion.div>
            )}

            {activeTab === 'analysis' && (
              <motion.div 
                key="analysis"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="flex gap-4">
                  <div className="flex-1 relative">
                    <textarea
                      value={queryInput}
                      onChange={(e) => setQueryInput(e.target.value)}
                      placeholder="Enter strategic query (e.g., 'Analyze the impact of Arctic trade route militarization on Nordic security')..."
                      className="w-full h-32 bg-zinc-900 border border-zinc-800 rounded-xl p-4 text-sm focus:outline-none focus:border-emerald-500 transition-all resize-none"
                    />
                    <div className="absolute bottom-3 right-3 flex gap-2">
                      <button 
                        onClick={handleRunAnalysis}
                        disabled={isAnalyzing || !queryInput.trim()}
                        className="px-4 py-2 bg-emerald-500 text-black font-bold text-xs rounded-lg hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                      >
                        {isAnalyzing ? <Loader2 className="animate-spin" size={14} /> : <Zap size={14} fill="currentColor" />}
                        Execute Analysis
                      </button>
                    </div>
                  </div>
                </div>

                {currentAnalysis && (
                  <Card title="Output: Strategic Report">
                    <div className="flex justify-end mb-4">
                      <button 
                        onClick={async () => {
                          const audioUrl = await gemini.generateSpeech(currentAnalysis);
                          const audio = new Audio(audioUrl);
                          audio.play();
                        }}
                        className="flex items-center gap-2 px-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-[10px] font-bold hover:bg-zinc-700 transition-all"
                      >
                        <Volume2 size={12} />
                        Read Report Aloud
                      </button>
                    </div>
                    <div className="prose prose-invert prose-emerald max-w-none text-sm">
                      <Markdown>{currentAnalysis}</Markdown>
                    </div>
                  </Card>
                )}
              </motion.div>
            )}

            {activeTab === 'intelligence' && (
              <motion.div 
                key="intelligence"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <Card title="Global Search Grounding">
                    <div className="space-y-4">
                      <div className="flex gap-2">
                        <input 
                          type="text" 
                          placeholder="Search real-time intelligence..."
                          className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
                          onKeyDown={async (e) => {
                            if (e.key === 'Enter') {
                              const target = e.target as HTMLInputElement;
                              const result = await gemini.searchIntelligence(target.value);
                              setCurrentAnalysis(result.text);
                            }
                          }}
                        />
                        <button className="p-2 bg-emerald-500 text-black rounded-lg hover:bg-emerald-400">
                          <Search size={16} />
                        </button>
                      </div>
                      <p className="text-[10px] text-zinc-500 italic">Powered by Google Search Grounding</p>
                    </div>
                  </Card>

                  <Card title="Geospatial Intelligence">
                    <div className="space-y-4">
                      <div className="flex gap-2">
                        <input 
                          type="text" 
                          placeholder="Locate strategic assets/regions..."
                          className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
                          onKeyDown={async (e) => {
                            if (e.key === 'Enter') {
                              const target = e.target as HTMLInputElement;
                              const result = await gemini.mapIntelligence(target.value, userLocation);
                              setCurrentAnalysis(result.text);
                            }
                          }}
                        />
                        <button className="p-2 bg-emerald-500 text-black rounded-lg hover:bg-emerald-400">
                          <MapIcon size={16} />
                        </button>
                      </div>
                      <p className="text-[10px] text-zinc-500 italic">Powered by Google Maps Grounding</p>
                    </div>
                  </Card>
                </div>

                {currentAnalysis && (
                  <Card title="Intelligence Briefing">
                    <div className="prose prose-invert prose-emerald max-w-none text-sm">
                      <Markdown>{currentAnalysis}</Markdown>
                    </div>
                  </Card>
                )}
              </motion.div>
            )}

            {activeTab === 'media' && (
              <motion.div 
                key="media"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="grid grid-cols-1 md:grid-cols-3 gap-6"
              >
                <Card title="Asset Configuration" className="md:col-span-1">
                  <div className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-[10px] font-mono uppercase text-zinc-500">Analysis Tools</label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col items-center justify-center p-3 bg-zinc-900 border border-zinc-800 rounded-lg cursor-pointer hover:border-emerald-500/50 transition-all group">
                          <ImageIcon size={18} className="text-zinc-500 group-hover:text-emerald-500" />
                          <span className="text-[10px] mt-1">Analyze Image</span>
                          <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setIsGeneratingMedia(true);
                            const reader = new FileReader();
                            reader.onload = async () => {
                              const base64 = reader.result as string;
                              const result = await gemini.analyzeGeopoliticalQuery(`Analyze this image for strategic intelligence: ${mediaPrompt}`, base64);
                              setCurrentAnalysis(result);
                              setActiveTab('analysis');
                              setIsGeneratingMedia(false);
                            };
                            reader.readAsDataURL(file);
                          }} />
                        </label>
                        <label className="flex flex-col items-center justify-center p-3 bg-zinc-900 border border-zinc-800 rounded-lg cursor-pointer hover:border-emerald-500/50 transition-all group">
                          <Mic size={18} className="text-zinc-500 group-hover:text-emerald-500" />
                          <span className="text-[10px] mt-1">Transcribe Audio</span>
                          <input type="file" accept="audio/*" className="hidden" onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setIsGeneratingMedia(true);
                            const reader = new FileReader();
                            reader.onload = async () => {
                              const base64 = (reader.result as string).split(',')[1];
                              const result = await gemini.transcribeAudio(base64);
                              setCurrentAnalysis(result);
                              setActiveTab('analysis');
                              setIsGeneratingMedia(false);
                            };
                            reader.readAsDataURL(file);
                          }} />
                        </label>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-mono uppercase text-zinc-500">Asset Type</label>
                      <div className="flex gap-2">
                        <button 
                          onClick={() => setMediaType('image')}
                          className={cn("flex-1 py-2 text-xs font-bold rounded-lg border transition-all", mediaType === 'image' ? "bg-emerald-500/10 border-emerald-500 text-emerald-500" : "bg-zinc-900 border-zinc-800 text-zinc-400")}
                        >
                          Image
                        </button>
                        <button 
                          onClick={() => setMediaType('video')}
                          className={cn("flex-1 py-2 text-xs font-bold rounded-lg border transition-all", mediaType === 'video' ? "bg-emerald-500/10 border-emerald-500 text-emerald-500" : "bg-zinc-900 border-zinc-800 text-zinc-400")}
                        >
                          Video
                        </button>
                      </div>
                    </div>

                    {mediaType === 'image' && (
                      <div className="space-y-2">
                        <label className="text-[10px] font-mono uppercase text-zinc-500">Resolution</label>
                        <select 
                          value={imageSize}
                          onChange={(e) => setImageSize(e.target.value as any)}
                          className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-xs focus:outline-none focus:border-emerald-500"
                        >
                          <option value="1K">1K (Standard)</option>
                          <option value="2K">2K (High Def)</option>
                          <option value="4K">4K (Ultra High Def)</option>
                        </select>
                      </div>
                    )}

                    <div className="space-y-2">
                      <label className="text-[10px] font-mono uppercase text-zinc-500">Aspect Ratio</label>
                      <select 
                        value={aspectRatio}
                        onChange={(e) => setAspectRatio(e.target.value)}
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-xs focus:outline-none focus:border-emerald-500"
                      >
                        <option value="1:1">1:1 Square</option>
                        <option value="16:9">16:9 Landscape</option>
                        <option value="9:16">9:16 Portrait</option>
                        <option value="4:3">4:3 Classic</option>
                        <option value="21:9">21:9 Ultrawide</option>
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-mono uppercase text-zinc-500">Prompt</label>
                      <textarea
                        value={mediaPrompt}
                        onChange={(e) => setMediaPrompt(e.target.value)}
                        placeholder="Describe the asset..."
                        className="w-full h-24 bg-zinc-900 border border-zinc-800 rounded-lg p-3 text-xs focus:outline-none focus:border-emerald-500 resize-none"
                      />
                    </div>

                    <button 
                      onClick={handleGenerateMedia}
                      disabled={isGeneratingMedia || !mediaPrompt.trim()}
                      className="w-full py-3 bg-emerald-500 text-black font-bold text-xs rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                    >
                      {isGeneratingMedia ? <Loader2 className="animate-spin" size={14} /> : <Zap size={14} fill="currentColor" />}
                      Generate Asset
                    </button>
                  </div>
                </Card>

                <Card title="Visual Output" className="md:col-span-2 min-h-[400px] flex flex-col items-center justify-center">
                  {isGeneratingMedia ? (
                    <div className="text-center space-y-4">
                      <Loader2 className="animate-spin text-emerald-500 mx-auto" size={40} />
                      <p className="text-xs font-mono text-zinc-500 animate-pulse">SYNTHESIZING NEURAL ASSET...</p>
                    </div>
                  ) : generatedMediaUrl ? (
                    <div className="w-full h-full flex flex-col items-center gap-4">
                      {mediaType === 'image' ? (
                        <img src={generatedMediaUrl} alt="Generated" className="max-w-full max-h-[500px] rounded-lg border border-zinc-800 shadow-2xl" />
                      ) : (
                        <video src={generatedMediaUrl} controls className="max-w-full max-h-[500px] rounded-lg border border-zinc-800 shadow-2xl" />
                      )}
                      <div className="flex gap-2">
                        <a href={generatedMediaUrl} download={`geostrat-${Date.now()}`} className="flex items-center gap-2 px-4 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-xs font-bold hover:bg-zinc-800 transition-all">
                          <Download size={14} />
                          Export Asset
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center space-y-2 opacity-30">
                      <ImageIcon size={48} className="mx-auto" />
                      <p className="text-xs font-mono">WAITING FOR INPUT...</p>
                    </div>
                  )}
                </Card>
              </motion.div>
            )}

            {activeTab === 'history' && (
              <motion.div 
                key="history"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 gap-4">
                  {analyses.map(analysis => (
                    <div key={analysis.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 hover:border-emerald-500/30 transition-all">
                      <div className="flex justify-between items-start mb-4">
                        <div>
                          <h3 className="text-lg font-bold text-white">{analysis.title}</h3>
                          <p className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest">
                            {analysis.type} • {new Date(analysis.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <button 
                          onClick={() => deleteDoc(doc(db, 'analyses', analysis.id))}
                          className="p-2 text-zinc-600 hover:text-red-500 transition-all"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                      <div className="prose prose-invert prose-emerald max-w-none text-sm line-clamp-3">
                        <Markdown>{analysis.content}</Markdown>
                      </div>
                      <button 
                        onClick={() => {
                          setCurrentAnalysis(analysis.content);
                          setQueryInput(analysis.title);
                          setActiveTab('analysis');
                        }}
                        className="mt-4 text-xs font-bold text-emerald-500 hover:text-emerald-400 flex items-center gap-1"
                      >
                        View Full Report <ChevronRight size={14} />
                      </button>
                    </div>
                  ))}
                  {analyses.length === 0 && (
                    <div className="text-center py-20 opacity-30">
                      <History size={48} className="mx-auto mb-4" />
                      <p className="text-sm font-mono">NO ARCHIVED LOGS FOUND</p>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
