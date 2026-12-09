import React, { useState } from 'react';
import { Search, FileUp, ShieldCheck, ArrowRight } from 'lucide-react';

interface NavbarProps {
  activeView: 'dashboard' | 'take-exam' | 'create-exam' | 'forbidden';
  isAdmin: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNavigateDashboard: () => void;
  onNavigateCreate: () => void;
  onOpenExamByLinkOrCode: (rawLinkOrId: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeView,
  isAdmin,
  searchQuery,
  onSearchChange,
  onNavigateDashboard,
  onNavigateCreate,
  onOpenExamByLinkOrCode,
}) => {
  const [directLinkInput, setDirectLinkInput] = useState('');

  const handleLinkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!directLinkInput.trim()) return;
    onOpenExamByLinkOrCode(directLinkInput.trim());
    setDirectLinkInput('');
  };

  return (
    <header className="app-header sticky top-0 z-40">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={onNavigateDashboard}
            className="text-base font-extrabold tracking-tight whitespace-nowrap shrink-0 cursor-pointer focus:outline-none text-slate-900"
          >
            <span>Luyện Đề</span>
            <span className="text-[#1d4ed8]"> Online</span>
          </button>

          {isAdmin && (
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Quyền Admin</span>
            </span>
          )}
        </div>

        <form
          onSubmit={handleLinkSubmit}
          className="hidden md:flex items-center gap-1.5 w-72 lg:w-80"
        >
          <input
            type="text"
            aria-label="Vào link hoặc mã đề thi"
            value={directLinkInput}
            onChange={(e) => setDirectLinkInput(e.target.value)}
            placeholder="Nhập mã đề hoặc link đề..."
            className="app-input w-full text-xs rounded-lg px-3 py-1.5"
          />
          <button
            type="submit"
            className="app-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer flex items-center gap-1 whitespace-nowrap"
            title="Mở đề theo link/mã"
          >
            <span>Vào đề</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </form>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative w-48 sm:w-64">
            <input
              type="search"
              aria-label="Tìm kiếm đề thi"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                if (activeView !== 'dashboard') {
                  onNavigateDashboard();
                }
              }}
              placeholder="Tìm kiếm đề thi..."
              className="app-input w-full text-xs rounded-lg pl-3 pr-8 py-1.5"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={onNavigateCreate}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'create-exam'
                  ? 'app-btn-primary'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Tạo Đề / .docx</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
