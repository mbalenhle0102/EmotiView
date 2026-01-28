
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { 
  Activity, 
  Upload, 
  FileText, 
  Download, 
  Settings, 
  BrainCircuit, 
  Loader2,
  AlertCircle,
  Filter,
  RefreshCw,
  Sparkles,
  CheckCircle,
  X,
  Zap,
  BarChart2
} from './components/Icons';
import { ApiKeyModal } from './components/ApiKeyModal';
import { ResultsTable } from './components/ResultsTable';
import { SentimentDistributionChart, EmotionBarChart, ComparativeDistributionChart } from './components/Charts';
import { analyzeSentimentBatch, GeminiError } from './services/geminiService';
import { AnalysisResult, BatchProgress, InputMode, SentimentType, FilterType, ErrorDetails } from './types';
import { v4 as uuidv4 } from 'uuid';
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const generateId = () => Math.random().toString(36).substring(2, 9);

const SAMPLE_TEXTS = [
  "I absolutely loved the service! 🤩 The staff was incredibly helpful and the atmosphere was perfect.",
  "Honestly, I waited 45 minutes for a cold burger. 🍔❄️ Not coming back.",
  "The product works as described, but the shipping was a bit slower than expected. 📦",
  "Oh great, another delay. Just what I needed today! 🙄 (Sarcastic)",
  "I'm so frustrated with this software, it crashes every time I try to save. 💻💥",
  "Wow, this new update is a game changer. Efficiency has doubled! 🚀✨",
];

const Toast = ({ message, type, onClose }: { message: string, type: 'success' | 'error', onClose: () => void }) => (
  <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-6 py-4 rounded-xl border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] animate-in slide-in-from-bottom-5 fade-in duration-300 ${type === 'success' ? 'bg-green-100 text-black' : 'bg-red-100 text-black'}`}>
    {type === 'success' ? <CheckCircle size={20} className="text-green-600" /> : <AlertCircle size={20} className="text-red-600" />}
    <span className="font-bold">{message}</span>
    <button onClick={onClose} className="ml-2 hover:bg-black/10 rounded p-1"><X size={16} /></button>
  </div>
);

const StatCard = ({ title, value, subtitle, icon: Icon, colorClass }: any) => (
  <div className={`bg-white p-5 rounded-xl border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:translate-y-[-2px] hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] transition-all`}>
    <div className="flex justify-between items-start mb-2">
      <span className="text-xs font-black uppercase tracking-wider text-gray-500">{title}</span>
      <div className={`p-2 rounded-lg border-2 border-black ${colorClass}`}>
        <Icon size={18} className="text-black" />
      </div>
    </div>
    <div className="text-3xl font-black text-black">{value}</div>
    {subtitle && <div className="text-xs font-bold text-gray-600 mt-1">{subtitle}</div>}
  </div>
);

export default function App() {
  const [apiKey, setApiKey] = useState<string>(process.env.API_KEY || '');
  const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState(false);
  const [inputMode, setInputMode] = useState<InputMode>('single');
  const [textInput, setTextInput] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [results, setResults] = useState<AnalysisResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorDetails, setErrorDetails] = useState<ErrorDetails | null>(null);
  const [batchProgress, setBatchProgress] = useState<BatchProgress>({ total: 0, processed: 0, errors: 0, isProcessing: false });
  const [filter, setFilter] = useState<FilterType>('ALL');
  const [toast, setToast] = useState<{ msg: string, type: 'success' | 'error' } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredResults = filter === 'ALL' 
    ? results 
    : results.filter(r => r.sentiment === filter);

  const totalAnalyzed = results.length;
  const sarcasticCount = results.filter(r => r.isSarcastic).length;
  const averageConfidence = totalAnalyzed > 0 
    ? (results.reduce((acc, curr) => acc + curr.confidence, 0) / totalAnalyzed * 100).toFixed(0)
    : '0';
  
  const uniqueSources = new Set(results.map(r => r.source || 'Default')).size;

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
  };

  const processBatch = useCallback(async (texts: string[], label: string) => {
    if (!apiKey) {
      setIsApiKeyModalOpen(true);
      return;
    }

    setIsProcessing(true);
    setErrorDetails(null);
    setBatchProgress({ total: texts.length, processed: 0, errors: 0, isProcessing: true });

    const CHUNK_SIZE = 8;
    let authErrorOccurred = false;
    let criticalError = null;
    
    try {
      for (let i = 0; i < texts.length; i += CHUNK_SIZE) {
        if (authErrorOccurred) break;
        const chunk = texts.slice(i, i + CHUNK_SIZE);
        try {
          const chunkResults = await analyzeSentimentBatch(chunk, apiKey);
          const newResults: AnalysisResult[] = chunkResults.map((r, idx) => ({
            ...r,
            id: generateId(),
            text: chunk[idx],
            source: label || 'Default Batch',
            timestamp: Date.now()
          }));
          setResults(prev => [...newResults, ...prev]); 
          setBatchProgress(prev => ({
            ...prev,
            processed: Math.min(prev.processed + chunk.length, prev.total)
          }));
        } catch (err: any) {
          if (err instanceof GeminiError && err.code === 'AUTH_ERROR') {
             authErrorOccurred = true;
             setApiKey('');
             setIsApiKeyModalOpen(true);
             criticalError = err;
             break;
          }
          setBatchProgress(prev => ({ ...prev, errors: prev.errors + chunk.length }));
          if (!authErrorOccurred) {
             showToast(`Batch failed.`, "error");
          }
        }
      }
      
      if (criticalError) {
         setErrorDetails({
             title: "Authentication Failed",
             message: criticalError.message,
             code: criticalError.code,
             solution: criticalError.solution,
             status: criticalError.status
         });
         showToast("Authentication Failed", "error");
      }
    } catch (err: any) {
      const message = err instanceof Error ? err.message : "An unexpected error occurred";
      setErrorDetails({ title: "System Error", message });
    } finally {
      setIsProcessing(false);
      setBatchProgress(prev => ({ ...prev, isProcessing: false }));
    }
  }, [apiKey]);

  const handleSingleAnalyze = () => {
    if (!textInput.trim()) return;
    processBatch([textInput.trim()], sourceLabel || 'Manual Input');
    setTextInput('');
  };

  const handleLoadSample = () => {
    processBatch(SAMPLE_TEXTS, "Sample Data");
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
       showToast("File is too large. Max size is 2MB.", "error");
       return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      let texts: string[] = content.split(/\r?\n/).filter(line => line.trim().length > 0);
      if (texts.length > 100) texts = texts.slice(0, 100);
      if (texts.length > 0) processBatch(texts, sourceLabel || file.name.split('.')[0]);
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast("Text copied to clipboard", "success");
  };

  const downloadJSON = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(results, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", "emotiview_results.json");
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const downloadCSV = () => {
    const headers = ["ID", "Source", "Text", "Sentiment", "Emotion", "Is Sarcastic", "Confidence", "Keywords"];
    const rows = results.map(r => [
      r.id, r.source || 'N/A', `"${r.text.replace(/"/g, '""')}"`, r.sentiment, r.emotion, r.isSarcastic ? "Yes" : "No", r.confidence, `"${r.keywords.join('; ')}"`
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", "emotiview_results.csv");
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const downloadPDF = () => {
    try {
      const doc = new jsPDF();
      doc.setFontSize(20);
      doc.setTextColor(14, 165, 233);
      doc.text("EmotiView Analysis Report", 14, 22);
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 30);
      doc.text(`Total Records: ${results.length}`, 14, 35);
      const tableColumn = ["Source", "Sentiment", "Emotion", "Score", "Sarcasm", "Text"];
      const tableRows = results.map(r => [
        r.source || 'N/A', r.sentiment, r.emotion, (r.confidence * 100).toFixed(0) + '%', r.isSarcastic ? 'Yes' : 'No', r.text.substring(0, 60) + (r.text.length > 60 ? '...' : '')
      ]);
      autoTable(doc, {
        head: [tableColumn],
        body: tableRows,
        startY: 40,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [14, 165, 233], textColor: 255 },
        alternateRowStyles: { fillColor: [240, 249, 255] },
      });
      doc.save("emotiview_results.pdf");
      showToast("PDF Exported", "success");
    } catch (err) {
      showToast("Failed to generate PDF", "error");
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-sky-50 font-sans text-slate-900">
      <ApiKeyModal isOpen={isApiKeyModalOpen} onClose={() => setIsApiKeyModalOpen(false)} onSave={setApiKey} />
      {toast && <Toast message={toast.msg} type={toast.type} onClose={() => setToast(null)} />}

      <aside className="w-full md:w-64 bg-sky-100 border-b md:border-b-0 md:border-r-2 border-black flex flex-col md:fixed md:h-full z-10 shadow-[2px_0px_0px_0px_rgba(0,0,0,0.05)]">
        <div className="p-6 border-b-2 border-black flex items-center gap-3 bg-sky-100">
          <div className="p-2 bg-white border-2 border-black rounded-lg text-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
            <BrainCircuit size={24} />
          </div>
          <div>
            <h1 className="font-extrabold text-black text-lg tracking-tight">EmotiView</h1>
            <p className="text-xs text-sky-800 font-bold">AI Analytics</p>
          </div>
        </div>
        <nav className="flex-1 p-4 space-y-6 overflow-y-auto">
          <div>
            <h3 className="text-xs font-black text-sky-900 uppercase tracking-wider mb-3 px-2">Analysis Mode</h3>
            <div className="space-y-2">
              <button onClick={() => setInputMode('single')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-bold transition-all border-2 ${inputMode === 'single' ? 'bg-sky-300 text-black border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]' : 'bg-transparent border-transparent hover:border-black hover:bg-white'}`}>
                <FileText size={18} /> Single Text
              </button>
              <button onClick={() => setInputMode('batch')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-bold transition-all border-2 ${inputMode === 'batch' ? 'bg-sky-300 text-black border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]' : 'bg-transparent border-transparent hover:border-black hover:bg-white'}`}>
                <Upload size={18} /> Batch / File
              </button>
            </div>
          </div>
          <button onClick={handleLoadSample} disabled={isProcessing} className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-bold transition-all border-2 bg-transparent hover:border-black hover:bg-white">
            <Sparkles size={18} /> Load Sample Data
          </button>
        </nav>
        <div className="p-4 border-t-2 border-black bg-sky-100">
          <button onClick={() => setIsApiKeyModalOpen(true)} className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-bold transition-all border-2 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-[2px] active:translate-y-[2px] ${!apiKey ? 'border-red-500 bg-red-50 text-red-600' : 'border-black text-sky-900 bg-white'}`}>
            <Settings size={18} /> {apiKey ? 'API Configured' : 'Configure API Key'}
          </button>
        </div>
      </aside>

      <main className="flex-1 md:ml-64 p-4 md:p-8 overflow-y-auto">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="text-4xl font-black text-black tracking-tight mb-2">Dashboard</h2>
              <div className="flex gap-2 text-sm font-bold text-sky-800">
                <span className="bg-sky-200 px-2 py-0.5 rounded border border-sky-400">Gemini 2.5 Flash</span>
                <span className="bg-sky-200 px-2 py-0.5 rounded border border-sky-400">Nuanced Scaling</span>
              </div>
            </div>
            {results.length > 0 && (
              <div className="inline-flex rounded-lg shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] border-2 border-black bg-white overflow-hidden">
                <button onClick={downloadCSV} className="px-4 py-2 hover:bg-sky-100 text-black text-sm font-bold border-r-2 border-black flex items-center gap-2"><Download size={14} /> CSV</button>
                <button onClick={downloadJSON} className="px-4 py-2 hover:bg-sky-100 text-black text-sm font-bold border-r-2 border-black flex items-center gap-2"><Download size={14} /> JSON</button>
                <button onClick={downloadPDF} className="px-4 py-2 hover:bg-sky-100 text-black text-sm font-bold flex items-center gap-2"><FileText size={14} /> PDF</button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard title="Total Analyzed" value={totalAnalyzed} subtitle="Text segments" icon={FileText} colorClass="bg-blue-200" />
            <StatCard title="Avg. Confidence" value={`${averageConfidence}%`} subtitle="Model certainty" icon={Activity} colorClass="bg-green-200" />
            <StatCard title="Sarcasm Detected" value={sarcasticCount} subtitle="Potential irony" icon={Sparkles} colorClass="bg-purple-200" />
            <StatCard title="Extreme Sentiment" value={results.filter(r => r.sentiment === SentimentType.VERY_NEGATIVE || r.sentiment === SentimentType.VERY_POSITIVE).length} subtitle="Strong emotions" icon={AlertCircle} colorClass="bg-rose-200" />
          </div>

          <section className="bg-white rounded-xl border-2 border-black p-6 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
            <h3 className="text-xl font-extrabold text-black mb-6 flex items-center gap-2">
              {inputMode === 'single' ? <FileText size={24} className="text-sky-600" /> : <Upload size={24} className="text-sky-600" />}
              {inputMode === 'single' ? 'Analyze Text' : 'Batch Upload'}
            </h3>
            <div className="mb-4">
               <label className="block text-xs font-bold uppercase text-gray-500 mb-1">Source Label (Optional)</label>
               <input type="text" value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} placeholder="e.g., Support, Reviews, Competitor X" className="w-full md:w-1/2 px-4 py-2 border-2 border-black rounded-lg focus:ring-2 focus:ring-sky-500 outline-none font-medium text-sm" />
            </div>
            {inputMode === 'single' ? (
              <div className="space-y-4">
                <textarea value={textInput} onChange={(e) => setTextInput(e.target.value)} placeholder="Enter text to analyze nuanced sentiment..." className="w-full h-32 px-4 py-3 border-2 border-black rounded-lg focus:ring-2 focus:ring-sky-500 outline-none resize-none font-medium bg-sky-50" />
                <div className="flex justify-end">
                  <button onClick={handleSingleAnalyze} disabled={isProcessing || !textInput.trim()} className="flex items-center gap-2 px-8 py-3 bg-sky-500 text-white border-2 border-black rounded-lg font-bold shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] active:translate-y-1 active:shadow-none transition-all">
                    {isProcessing ? <Loader2 className="animate-spin" size={20} /> : <BrainCircuit size={20} />} Analyze Now
                  </button>
                </div>
              </div>
            ) : (
              <div className="border-2 border-dashed border-black rounded-lg p-10 text-center hover:bg-sky-50 cursor-pointer bg-gray-50 group" onClick={() => fileInputRef.current?.click()}>
                <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept=".txt,.csv" className="hidden" />
                <div className="w-16 h-16 bg-white border-2 border-black rounded-xl flex items-center justify-center mx-auto mb-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] group-hover:scale-110 transition-transform">
                  <Upload size={28} className="text-sky-600" />
                </div>
                <h4 className="text-black font-bold text-lg mb-1">Click to upload CSV or TXT</h4>
              </div>
            )}
            {errorDetails && (
              <div className="mt-6 p-5 bg-red-50 border-2 border-red-500 rounded-xl flex items-start gap-4">
                  <AlertCircle size={24} className="text-red-600 shrink-0" />
                  <div>
                      <h4 className="text-lg font-black text-red-700 mb-1">{errorDetails.title}</h4>
                      <p className="font-bold text-red-900">{errorDetails.message}</p>
                  </div>
              </div>
            )}
            {batchProgress.isProcessing && (
              <div className="mt-6 space-y-2">
                <div className="flex justify-between text-sm font-bold text-black">
                  <span className="flex items-center gap-2"><Loader2 className="animate-spin" size={14} /> Processing...</span>
                  <span>{batchProgress.processed}/{batchProgress.total}</span>
                </div>
                <div className="h-5 bg-white rounded-full overflow-hidden border-2 border-black">
                  <div className="h-full bg-sky-500 border-r-2 border-black transition-all" style={{ width: `${(batchProgress.processed / batchProgress.total) * 100}%` }} />
                </div>
              </div>
            )}
          </section>

          {results.length > 0 && (
            <div className={`grid grid-cols-1 gap-6 ${uniqueSources > 1 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
              <div className="bg-white rounded-xl border-2 border-black p-6 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                <h3 className="text-lg font-extrabold text-black mb-4 flex items-center gap-2"><Activity size={20} /> Distribution</h3>
                <SentimentDistributionChart results={results} />
              </div>
              <div className="bg-white rounded-xl border-2 border-black p-6 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                <h3 className="text-lg font-extrabold text-black mb-4 flex items-center gap-2"><BrainCircuit size={20} /> Emotions</h3>
                <EmotionBarChart results={results} />
              </div>
              {uniqueSources > 1 && (
                <div className="bg-white rounded-xl border-2 border-black p-6 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                   <h3 className="text-lg font-extrabold text-black mb-4 flex items-center gap-2"><BarChart2 size={20} /> Comparison</h3>
                   <ComparativeDistributionChart results={results} />
                </div>
              )}
            </div>
          )}

          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-sky-100 p-4 rounded-xl border-2 border-black">
               <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-2 sm:pb-0">
                  <Filter size={20} className="text-black mr-2 shrink-0" />
                  {(['ALL', ...Object.values(SentimentType)] as const).map((type) => (
                    <button key={type} onClick={() => setFilter(type)} className={`px-4 py-1.5 rounded-lg text-xs font-bold border-2 transition-all whitespace-nowrap ${filter === type ? 'bg-black text-white' : 'bg-white hover:bg-sky-200'}`}>
                      {type}
                    </button>
                  ))}
               </div>
               {results.length > 0 && (
                 <button onClick={() => setResults([])} className="flex items-center gap-2 text-sm text-red-600 font-bold border-2 border-red-600 px-4 py-2 rounded-lg bg-white hover:bg-red-50 shadow-[2px_2px_0px_0px_rgba(220,38,38,1)] active:shadow-none active:translate-x-[2px] active:translate-y-[2px]">
                   <RefreshCw size={16} /> Reset
                 </button>
               )}
            </div>
            <ResultsTable results={filteredResults} onDelete={(id) => setResults(prev => prev.filter(r => r.id !== id))} onCopy={handleCopy} />
          </section>
        </div>
      </main>
    </div>
  );
}
