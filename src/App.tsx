import React, { useState, useEffect, useRef } from 'react';
import {
  Loader2,
  FileSearch,
  Stethoscope,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Heart,
  Edit3,
  Trash2,
  Sparkles,
  ExternalLink,
  Users,
} from 'lucide-react';

interface Diagnosis {
  name: string;
  evidence: string;
  confidence: string;
}

interface ApiResponse {
  status?: 'success' | 'insufficient_data';
  message?: string;
  diagnoses?: Diagnosis[];
  error?: string;
}

const MAX_PATIENT_DATA_LENGTH = 8000;
const REQUEST_TIMEOUT_MS = 35000;
const FALLBACK_VISITOR_COUNT = 1260;

// Deduplicate initial visitor-count fetch across React StrictMode double mounts.
let visitorCountRequest: Promise<number> | null = null;

function getOrFetchVisitorCount(): Promise<number> {
  if (!visitorCountRequest) {
    visitorCountRequest = (async () => {
      try {
        let hasVisited = false;
        try {
          hasVisited = sessionStorage.getItem('nanda_visited') === 'true';
        } catch {
          // Ignore storage access errors in private/restricted browsers
        }

        const method = hasVisited ? 'GET' : 'POST';
        const res = await fetch('/api/visitor-count', {
          method,
          headers: { 'Content-Type': 'application/json' },
        });
        if (res.ok) {
          const data = await res.json();
          const count = typeof data?.count === 'number' ? data.count : FALLBACK_VISITOR_COUNT;
          try {
            sessionStorage.setItem('nanda_visited', 'true');
          } catch {
            // Ignore storage write errors
          }
          return count;
        }
        return FALLBACK_VISITOR_COUNT;
      } catch {
        return FALLBACK_VISITOR_COUNT;
      }
    })();
  }
  return visitorCountRequest;
}

export default function App() {
  const [patientData, setPatientData] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ApiResponse | null>(null);
  const [visitorCount, setVisitorCount] = useState<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    getOrFetchVisitorCount().then((count) => {
      if (active) {
        setVisitorCount(count);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleClear = () => {
    setPatientData('');
  };

  const handleAnalyze = async () => {
    if (loading || !patientData.trim()) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    setLoading(true);
    setResult(null);

    try {
      const res = await fetch('/api/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientData }),
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type') || '';
      const data: ApiResponse | null = contentType.includes('application/json')
        ? await res.json().catch(() => null)
        : null;

      if (!res.ok) {
        setResult({
          status: 'insufficient_data',
          error:
            data?.error ||
            (res.status === 504
              ? 'เซิร์ฟเวอร์ใช้เวลาประมวลผลนานเกินไปจ้ะ ลองกดวิเคราะห์ใหม่อีกครั้งนะ'
              : `เกิดข้อผิดพลาดจากเซิร์ฟเวอร์ (รหัส ${res.status}) ลองใหม่อีกครั้งนะจ๊ะ`),
        });
        return;
      }

      if (!data) {
        setResult({
          status: 'insufficient_data',
          error: 'ได้รับข้อมูลผิดรูปแบบจากเซิร์ฟเวอร์จ้ะ ลองใหม่อีกครั้งนะ',
        });
        return;
      }

      setResult(data);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (timedOut) {
          setResult({
            status: 'insufficient_data',
            error: 'การเชื่อมต่อใช้เวลานานเกินไปจ้ะ ลองตรวจสอบอินเทอร์เน็ตแล้วกดวิเคราะห์ใหม่อีกครั้งนะ',
          });
        }
        return;
      }
      setResult({
        status: 'insufficient_data',
        error: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้จ้ะ ลองใหม่อีกครั้งนะ',
      });
    } finally {
      window.clearTimeout(timeoutId);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setLoading(false);
      }
    }
  };

  const hasDiagnoses = Boolean(result?.status === 'success' && result.diagnoses && result.diagnoses.length > 0);

  return (
    <div className="min-h-screen bg-[#fcfbf9] text-stone-800 px-4 py-4 sm:px-6 sm:py-5 lg:px-10 lg:py-5 tracking-wide font-sans">
      <div className="max-w-5xl mx-auto space-y-5 lg:space-y-6">
        {/* Header */}
        <header className="flex flex-col items-center text-center space-y-2.5">
          <div className="h-20 w-20 lg:h-[88px] lg:w-[88px] bg-rose-50 rounded-full shadow-md overflow-hidden border-4 border-white flex items-center justify-center ring-2 ring-rose-100/80">
            <picture className="h-full w-full block">
              <source srcSet="/nurse-avatar.webp" type="image/webp" />
              <img
                src="/nurse.png"
                alt="Nurse Nanda"
                width={88}
                height={88}
                decoding="async"
                fetchPriority="high"
                className="h-full w-full object-cover"
              />
            </picture>
          </div>
          <div>
            <h1 className="text-3xl sm:text-4xl font-bold text-stone-800 leading-tight">
              ป้านัน
            </h1>
            <h2 className="text-base sm:text-lg font-medium text-stone-500 mt-0.5">
              ผู้ช่วยตั้ง Nursing Diagnosis
            </h2>
            <p className="text-rose-400 mt-1 text-sm font-medium flex items-center justify-center gap-1.5">
              <Heart size={15} className="fill-rose-100" />
              <span>อ้างอิง NANDA-I 2024-2026</span>
              <Heart size={15} className="fill-rose-100" />
            </p>
          </div>

          {/* Action & Stats Bar */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-0.5">
            <a
              href="https://script.google.com/macros/s/AKfycbx_BsZKF1y75ueDVr1nMKkWSWRIcgrTQYj4A7Uuww2Ov5P1OwPz3NQXBLreIT-qfQnsTA/exec"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-1.5 bg-rose-50 hover:bg-rose-100 active:scale-95 text-rose-600 font-medium rounded-full text-sm border border-rose-200/80 shadow-xs transition-all group"
            >
              <Sparkles size={15} className="text-rose-400 group-hover:rotate-12 transition-transform" />
              <span>พิเศษเฉพาะทาง</span>
              <ExternalLink size={13} className="opacity-70" />
            </a>

            {visitorCount !== null && (
              <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-white/90 text-stone-600 font-medium rounded-full text-sm border border-stone-200/70 shadow-xs">
                <Users size={15} className="text-rose-400" />
                <span>
                  จำนวนผู้เข้าใช้งาน: <strong className="text-stone-800 font-bold">{visitorCount.toLocaleString()}</strong> คน
                </span>
              </div>
            )}
          </div>
        </header>

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-7 items-stretch pb-6">
          {/* Input Section */}
          <section className="bg-white rounded-3xl lg:rounded-[2rem] shadow-sm border border-stone-100 p-5 sm:p-6 flex flex-col space-y-4 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-rose-200 via-rose-300 to-rose-200 pointer-events-none"></div>

            <div className="flex items-center justify-between pt-1">
              <label htmlFor="patient-data" className="text-lg sm:text-xl font-bold text-stone-700 flex items-center space-x-2.5">
                <Edit3 size={22} className="text-rose-400" />
                <span>บันทึกอาการผู้ป่วย</span>
              </label>

              {patientData.trim().length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-rose-600 bg-rose-50 hover:bg-rose-100 active:bg-rose-200 disabled:opacity-50 rounded-xl transition-all border border-rose-200/60 shadow-xs"
                  title="ล้างข้อความทั้งหมด"
                >
                  <Trash2 size={14} />
                  <span>เคลียร์ข้อมูล</span>
                </button>
              )}
            </div>

            <div className="relative flex-grow">
              <textarea
                id="patient-data"
                value={patientData}
                onChange={(e) => setPatientData(e.target.value)}
                maxLength={MAX_PATIENT_DATA_LENGTH}
                placeholder="เล่าอาการให้ป้านันฟังหน่อยจ้ะ เช่น อุณหภูมิร่างกาย อัตราการเต้นของหัวใจ ความเจ็บปวด หรือพฤติกรรมต่างๆ..."
                className="w-full h-full min-h-[190px] lg:min-h-[210px] p-4 sm:p-5 text-stone-700 bg-stone-50 hover:bg-stone-50/70 border-2 border-stone-100 rounded-2xl lg:rounded-[1.5rem] focus:outline-none focus:border-rose-200 focus:bg-white transition-all resize-none text-base sm:text-lg leading-relaxed placeholder:text-stone-400"
              />
            </div>

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={loading || !patientData.trim()}
              className="w-full py-3.5 bg-stone-800 hover:bg-stone-700 active:scale-[0.99] disabled:bg-stone-200 disabled:text-stone-400 text-white text-base sm:text-lg font-semibold rounded-2xl shadow-sm transition-all flex items-center justify-center space-x-2.5"
            >
              {loading ? (
                <>
                  <Loader2 size={22} className="animate-spin text-rose-300" />
                  <span>ป้านันกำลังเปิดตำรา...</span>
                </>
              ) : (
                <>
                  <span>ให้ป้านันช่วยวิเคราะห์ให้</span>
                  <ArrowRight size={22} className="text-rose-300" />
                </>
              )}
            </button>
          </section>

          {/* Results Section */}
          <section className="bg-white rounded-3xl lg:rounded-[2rem] shadow-sm border border-stone-100 p-5 sm:p-6 flex flex-col h-full min-h-[320px] lg:min-h-[350px] relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-stone-200 via-rose-200 to-stone-200 pointer-events-none"></div>

            <h2 className="text-lg sm:text-xl font-bold text-stone-700 flex items-center space-x-2.5 mb-4 pt-1">
              <Stethoscope size={22} className="text-rose-400" />
              <span>ผลการวินิจฉัยจากป้านัน</span>
            </h2>

            <div className="flex-grow flex flex-col">
              {!result && !loading && (
                <div className="animate-fade-in flex-grow flex flex-col items-center justify-center text-stone-400 p-6 text-center">
                  <FileSearch size={56} className="mb-4 text-stone-200 stroke-[1.5]" />
                  <p className="text-base sm:text-lg leading-relaxed max-w-sm">
                    กรอกข้อมูล อาการ / อาการแสดง
                    <br />
                    <span className="font-medium text-stone-500">Subjective / Objective Data</span>
                    <br />
                    เพื่อให้ป้านันช่วยสรุป Nursing Diagnosis ให้จ้ะ
                  </p>
                </div>
              )}

              {loading && (
                <div className="animate-fade-in flex-grow flex flex-col items-center justify-center space-y-6 text-rose-400 overflow-hidden w-full">
                  <div className="relative w-full h-24 mb-4 overflow-hidden">
                    <div className="animate-nurse-run absolute inset-0 text-7xl flex items-center justify-center select-none">
                      🏃‍♀️💨
                    </div>
                  </div>
                  <p className="text-xl font-medium animate-pulse text-stone-500">
                    ป้านันกำลังวิ่งไปเปิดตำรา...
                  </p>
                </div>
              )}

              {result && !loading && (
                <div className="animate-fade-in space-y-6">
                  {result.error && (
                    <div className="p-5 bg-red-50 text-red-800 rounded-2xl border border-red-100 flex items-start space-x-4">
                      <AlertCircle size={24} className="flex-shrink-0 mt-0.5 text-red-400" />
                      <div>
                        <h3 className="font-bold text-lg">โอ๊ะ! เกิดข้อผิดพลาด</h3>
                        <p className="mt-1 text-red-700">{result.error}</p>
                      </div>
                    </div>
                  )}

                  {result.message && (
                    <div
                      className={`p-5 rounded-2xl border flex items-start space-x-4 ${
                        hasDiagnoses
                          ? 'bg-[#f6fcf8] text-emerald-800 border-emerald-100'
                          : 'bg-rose-50 text-rose-800 border-rose-100'
                      }`}
                    >
                      {hasDiagnoses ? (
                        <CheckCircle2 size={24} className="flex-shrink-0 mt-0.5 text-emerald-400" />
                      ) : (
                        <AlertCircle size={24} className="flex-shrink-0 mt-0.5 text-rose-400" />
                      )}
                      <p className="text-lg leading-relaxed">{result.message}</p>
                    </div>
                  )}

                  {hasDiagnoses && result.diagnoses && (
                    <div className="space-y-5">
                      {result.diagnoses.map((diag, index) => {
                        const confidenceText = typeof diag.confidence === 'string' ? diag.confidence : '';
                        const dotColor = confidenceText.includes('สูง')
                          ? 'bg-emerald-400'
                          : confidenceText.includes('ต่ำ')
                            ? 'bg-rose-400'
                            : 'bg-amber-400';

                        return (
                          <div
                            key={`${diag.name}-${index}`}
                            style={{ animationDelay: `${index * 100}ms` }}
                            className="animate-slide-up relative p-6 pt-7 border border-stone-200 rounded-[1.5rem] bg-[#fcfbf9] overflow-hidden"
                          >
                            <div className="absolute top-0 left-0 w-8 h-8 flex items-center justify-center bg-rose-100 text-rose-600 font-bold rounded-br-2xl text-sm">
                              {index + 1}
                            </div>
                            <h3 className="font-bold text-xl text-stone-800 mb-4 ml-6 leading-tight">
                              {diag.name}
                            </h3>
                            <div className="space-y-4">
                              <div className="bg-white p-4 rounded-xl border border-stone-100">
                                <span className="text-xs font-bold text-rose-400 uppercase tracking-widest mb-2 block">
                                  หลักฐานสนับสนุน
                                </span>
                                <p className="text-stone-700 leading-relaxed text-lg">{diag.evidence}</p>
                              </div>
                              <div className="flex items-center space-x-3 bg-white px-4 py-3 rounded-xl border border-stone-100 w-fit">
                                <span className="text-xs font-bold text-stone-400 uppercase tracking-widest">
                                  ความเชื่อมั่น
                                </span>
                                <div className="h-4 w-px bg-stone-200"></div>
                                <div className="flex items-center space-x-2">
                                  <div className={`h-3 w-3 rounded-full ${dotColor}`} />
                                  <p className="text-stone-800 font-semibold">{confidenceText || 'ปานกลาง'}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {hasDiagnoses && (
                    <div className="mt-6 p-4 bg-stone-100/80 rounded-xl border border-stone-200">
                      <p className="text-xs text-stone-500 leading-relaxed text-center font-medium">
                        ผลลัพธ์นี้เป็นข้อเสนอแนะเพื่อสนับสนุนการตัดสินใจทางการพยาบาล ผู้ใช้งานต้องพิจารณาร่วมกับข้อมูลทางคลินิกและวิจารณญาณทางวิชาชีพ
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
