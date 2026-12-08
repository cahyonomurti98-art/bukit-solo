import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'Terjadi gangguan saat memuat data.';
    if (readable.includes('Quota exceeded')) {
      readable = 'Kuota harian database Firestore tercapai. Kuota akan reset otomatis besok.';
    } else if (readable.includes('permission') || readable.includes('PERMISSION_DENIED')) {
      readable = 'Akses database ditolak oleh aturan keamanan. Coba muat ulang halaman.';
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F8F6] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-[#DCE5DF] rounded-xl p-6 text-center">
            <div className="mx-auto w-12 h-12 rounded-lg bg-[#FEF3C7] text-[#B45309] flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-[#0F2419]">Terjadi Kendala Aplikasi</h2>
            <p className="mt-2 text-sm text-[#4D6659] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
