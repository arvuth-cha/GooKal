import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Droplet, 
  Plus, 
  Minus, 
  RotateCcw, 
  Sparkles, 
  Check, 
  CheckCircle2, 
  Settings2, 
  Award,
  Clock,
  Trash2,
  Calendar,
  Sun,
  Flame,
  Info,
  ChevronUp,
  Edit3,
  X
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatDateDMY, formatFullThaiDate } from '../../utils/dateUtils';
import { WaterLog, WaterDailyGoal } from '../../types/extendedFeatures';
import { playNotificationChime } from '../../utils/notificationService';
import { triggerHaptic } from '../../utils/voiceService';
import {
  getLocalDateKey,
  getWaterLogsForDate,
  getWaterGoal,
  saveWaterGoal,
  addWaterLog,
  deleteWaterLog,
  clearWaterLogsForDate,
  setWaterTotalMlForDate,
  DEFAULT_QUICK_WATER_AMOUNTS,
  subscribeWaterUpdates
} from '../../utils/waterService';

interface WaterTrackerProps {
  selectedDate: Date;
  onToast: (msg: string) => void;
  isOpen?: boolean;
  onToggleOpen?: () => void;
}

export const WaterTracker: React.FC<WaterTrackerProps> = ({
  selectedDate,
  onToast,
  isOpen: externalIsOpen,
  onToggleOpen
}) => {
  const [internalIsOpen, setInternalIsOpen] = useState<boolean>(true);
  const isOpen = externalIsOpen !== undefined ? externalIsOpen : internalIsOpen;
  const toggleOpen = () => {
    if (onToggleOpen) {
      onToggleOpen();
    } else {
      setInternalIsOpen(!internalIsOpen);
    }
  };

  const [goal, setGoal] = useState<WaterDailyGoal>(getWaterGoal);
  const [showGoalEditor, setShowGoalEditor] = useState<boolean>(false);
  const [customAmount, setCustomAmount] = useState<string>('300');
  const [showConfirmReset, setShowConfirmReset] = useState<boolean>(false);
  const [refreshTrigger, setRefreshTrigger] = useState<number>(0);

  // Inline editing for total consumed water & custom goal/card amounts
  const [isEditingTotal, setIsEditingTotal] = useState<boolean>(false);
  const [totalEditInput, setTotalEditInput] = useState<string>('0');
  const [goalTargetInput, setGoalTargetInput] = useState<string>(() => String(getWaterGoal().targetMl));
  const [quickAmountInputs, setQuickAmountInputs] = useState<string[]>(() =>
    (getWaterGoal().quickAmounts || DEFAULT_QUICK_WATER_AMOUNTS).map(String)
  );

  // Standardized local date key for selected date (YYYY-MM-DD)
  const dateStr = useMemo(() => getLocalDateKey(selectedDate), [selectedDate]);
  const isToday = useMemo(() => dateStr === getLocalDateKey(new Date()), [dateStr]);

  // Load logs strictly for this date
  const dayLogs = useMemo(() => {
    // Calling getWaterLogsForDate returns ONLY records matching dateStr
    // If it's a new day, returns [] -> 0 ml
    return getWaterLogsForDate(dateStr);
  }, [dateStr, refreshTrigger]);

  const currentTotalMl = useMemo(() => {
    return dayLogs.reduce((sum, l) => sum + (Number(l.amountMl) || 0), 0);
  }, [dayLogs]);

  // Calculate percentages and metrics
  const safeTargetMl = goal && goal.targetMl > 0 ? goal.targetMl : 2000;
  const rawPercent = Math.round((currentTotalMl / safeTargetMl) * 100);
  const percent = Math.min(100, Math.max(0, isNaN(rawPercent) ? 0 : rawPercent));
  const glassesCount = (currentTotalMl / 250).toFixed(1);

  const quickAmounts = useMemo(() => {
    const qa = goal.quickAmounts;
    return Array.isArray(qa) && qa.length === 4 ? qa : DEFAULT_QUICK_WATER_AMOUNTS;
  }, [goal.quickAmounts]);

  // Subscribe to updates & auto-detect midnight changes
  useEffect(() => {
    const unsubscribe = subscribeWaterUpdates(() => {
      setRefreshTrigger(prev => prev + 1);
      const latestGoal = getWaterGoal();
      setGoal(latestGoal);
      setGoalTargetInput(String(latestGoal.targetMl));
      setQuickAmountInputs((latestGoal.quickAmounts || DEFAULT_QUICK_WATER_AMOUNTS).map(String));
    });
    return unsubscribe;
  }, []);

  // Reset inline editor if selected date changes
  useEffect(() => {
    setIsEditingTotal(false);
  }, [dateStr]);

  const handleOpenTotalEditor = () => {
    setTotalEditInput(String(currentTotalMl));
    setIsEditingTotal(true);
    if (!isOpen) toggleOpen();
  };

  const handleSaveTotalEdit = () => {
    const parsed = parseInt(totalEditInput, 10);
    if (isNaN(parsed) || parsed < 0) {
      onToast('⚠️ กรุณากรอกปริมาณน้ำเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      return;
    }
    const savedTotal = setWaterTotalMlForDate(parsed, selectedDate);
    setIsEditingTotal(false);
    setRefreshTrigger(prev => prev + 1);
    playNotificationChime();
    triggerHaptic(25);
    onToast(`💧 ปรับปริมาณน้ำวันที่เลือกเป็น ${savedTotal.toLocaleString()} ml เรียบร้อย`);
  };

  const handleSaveCustomGoal = () => {
    const parsed = parseInt(goalTargetInput, 10);
    if (isNaN(parsed) || parsed < 500 || parsed > 15000) {
      onToast('⚠️ กรุณากรอกเป้าหมายน้ำระหว่าง 500 - 15,000 ml');
      return;
    }
    const updated = { ...goal, targetMl: parsed };
    setGoal(updated);
    saveWaterGoal(updated);
    onToast(`🎯 ตั้งเป้าหมายน้ำดื่มใหม่เป็น ${parsed.toLocaleString()} ml เรียบร้อย`);
  };

  const handleSaveQuickAmounts = () => {
    const parsed = quickAmountInputs.map((val, idx) => {
      const n = parseInt(val, 10);
      return Number.isFinite(n) && n >= 10 && n <= 5000 ? n : DEFAULT_QUICK_WATER_AMOUNTS[idx];
    });
    const updated = { ...goal, quickAmounts: parsed };
    setGoal(updated);
    saveWaterGoal(updated);
    setQuickAmountInputs(parsed.map(String));
    onToast(`✅ บันทึกปริมาณน้ำปุ่มลัดในการ์ด (${parsed.join(' / ')} ml) เรียบร้อย`);
  };

  // Handler: Add water
  const handleAddWater = (amountMl: number) => {
    const validMl = Math.max(10, Math.min(3000, Number(amountMl) || 250));
    addWaterLog(validMl, selectedDate);
    setRefreshTrigger(prev => prev + 1);
    playNotificationChime();
    triggerHaptic(25);

    const newTotal = currentTotalMl + validMl;
    if (newTotal >= goal.targetMl && currentTotalMl < goal.targetMl) {
      onToast(`🎉 สุดยอดมาก! ดื่มน้ำครบตามเป้าหมาย ${goal.targetMl} ml ประจำวันแล้ว! 💧`);
    } else {
      onToast(`💧 บันทึกดื่มน้ำ +${validMl} ml (รวมวันที่เลือก ${newTotal.toLocaleString()} ml)`);
    }
  };

  // Handler: Undo latest
  const handleUndo = () => {
    if (dayLogs.length === 0) return;
    const latestToday = dayLogs[0];
    deleteWaterLog(latestToday.id);
    setRefreshTrigger(prev => prev + 1);
    onToast(`↩️ ยกเลิกรายการล่าสุด -${latestToday.amountMl} ml`);
  };

  // Handler: Reset day's water to 0
  const handleResetDay = () => {
    clearWaterLogsForDate(dateStr);
    setShowConfirmReset(false);
    setRefreshTrigger(prev => prev + 1);
    onToast(`🔄 รีเซ็ตการดื่มน้ำของวันนี้เป็น 0 ml เรียบร้อยแล้ว`);
  };

  // Format date display (วัน/เดือน/ปี)
  const displayDateThai = `${formatFullThaiDate(selectedDate)} (${formatDateDMY(selectedDate)})`;

  return (
    <div className="bg-white rounded-3xl sm:rounded-[2.5rem] p-4 sm:p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-neutral-100/80 space-y-4 sm:space-y-5 w-full max-w-full overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-cyan-500 text-white flex items-center justify-center shadow-lg shadow-cyan-500/20 shrink-0">
            <Droplet size={20} className="animate-bounce" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <h3 className="font-bold text-neutral-900 text-base sm:text-lg tracking-tight">บันทึกการดื่มน้ำ</h3>
              {currentTotalMl >= goal.targetMl && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-800 flex items-center gap-1 shrink-0">
                  <Check size={11} /> ครบเป้า
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 mt-0.5 flex-wrap">
              <span className="text-[11px] sm:text-xs text-neutral-500 font-medium truncate">
                {isToday ? `📅 วันนี้ (${displayDateThai})` : `📅 ย้อนหลัง (${displayDateThai})`}
              </span>
              {currentTotalMl === 0 && (
                <span className="text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/60 shrink-0">
                  ✨ 0 ml
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {currentTotalMl > 0 && (
            showConfirmReset ? (
              <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 px-2 py-1 rounded-2xl animate-in fade-in">
                <span className="text-[10px] sm:text-[11px] font-bold text-rose-700">ล้าง?</span>
                <button
                  type="button"
                  id="water-header-confirm-reset-btn"
                  onClick={handleResetDay}
                  className="px-2 py-0.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] transition-colors cursor-pointer"
                >
                  ยืนยัน
                </button>
                <button
                  type="button"
                  onClick={() => setShowConfirmReset(false)}
                  className="px-1.5 py-0.5 rounded-xl bg-neutral-200 hover:bg-neutral-300 text-neutral-700 font-bold text-[10px] transition-colors cursor-pointer"
                >
                  ยกเลิก
                </button>
              </div>
            ) : (
              <button
                type="button"
                id="water-header-reset-btn"
                onClick={() => setShowConfirmReset(true)}
                className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-2xl bg-neutral-100 hover:bg-rose-50 text-neutral-600 hover:text-rose-600 border border-neutral-200 hover:border-rose-200 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
                title="รีเซ็ตการดื่มน้ำของวันนี้เป็น 0 ml"
              >
                <RotateCcw size={13} className="text-rose-500" />
                <span className="text-[11px] sm:text-xs">รีเซ็ต</span>
              </button>
            )
          )}

          <button
            type="button"
            id="water-tracker-goal-btn"
            onClick={() => {
              const nextState = !showGoalEditor;
              setShowGoalEditor(nextState);
              if (nextState && !isOpen) toggleOpen();
            }}
            className="p-2 sm:p-2.5 rounded-2xl bg-neutral-50 hover:bg-cyan-50 text-neutral-600 hover:text-cyan-700 border border-neutral-200 text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
            title="ปรับเป้าหมายและปริมาณน้ำในการ์ด"
          >
            <Settings2 size={15} />
            <span className="hidden sm:inline">ตั้งค่า ({goal.targetMl.toLocaleString()}ml)</span>
          </button>

          <button
            type="button"
            onClick={toggleOpen}
            className="p-1.5 sm:p-2 text-neutral-400 hover:text-neutral-600 rounded-xl hover:bg-neutral-100 transition-colors cursor-pointer"
            title={isOpen ? "ยุบเนื้อหา" : "ขยายเนื้อหา"}
          >
            <ChevronUp size={20} className={`transition-transform duration-300 ${isOpen ? '' : 'rotate-180'}`} />
          </button>
        </div>
      </div>

      {/* 1-Tap Quick Hydration Bar (Always accessible on dashboard) */}
      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-cyan-100/70">
        <span className="text-[10px] font-bold text-neutral-400 shrink-0">แตะดื่มน้ำทันที:</span>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {quickAmounts.slice(0, 3).map((amt, idx) => {
            const icons = ['🥛', '🍶', '🍼'];
            return (
              <button
                key={`bar-quick-${idx}`}
                type="button"
                id={`water-quick-add-${idx}-header`}
                onClick={(e) => { e.stopPropagation(); handleAddWater(amt); }}
                className="px-2.5 py-1 rounded-xl bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200/80 text-[11px] font-bold flex items-center gap-1 transition-all active:scale-95 shadow-2xs shrink-0 cursor-pointer"
                title={`บันทึกดื่มน้ำ +${amt} ml`}
              >
                <span>{icons[idx] || '💧'}</span>
                <span>+{amt}ml</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowGoalEditor(true);
              if (!isOpen) toggleOpen();
            }}
            className="px-2 py-1 rounded-xl bg-neutral-50 hover:bg-cyan-50 text-neutral-500 hover:text-cyan-700 border border-neutral-200 text-[10px] font-bold flex items-center gap-1 transition-all shrink-0 cursor-pointer"
            title="แก้ไขปริมาณน้ำในปุ่ม"
          >
            <Edit3 size={11} />
            <span>ปรับ</span>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden space-y-5"
          >

      {/* Goal & Card Amounts Editor Dropdown */}
      {showGoalEditor && (
        <div className="p-4 rounded-3xl bg-cyan-50/70 border border-cyan-200/80 space-y-3.5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-cyan-950">กำหนดเป้าหมายน้ำดื่มต่อวัน (ml)</h4>
            <span className="text-[10px] sm:text-[11px] text-cyan-700 font-semibold">น้ำหนักตัว (กก.) × 33-35 ml</span>
          </div>
          
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {[1500, 2000, 2200, 2500, 3000, 3500].map((ml) => (
              <button
                key={ml}
                type="button"
                onClick={() => {
                  const updated = { ...goal, targetMl: ml };
                  setGoal(updated);
                  setGoalTargetInput(String(ml));
                  saveWaterGoal(updated);
                  onToast(`🎯 ตั้งเป้าหมายน้ำดื่มใหม่เป็น ${ml.toLocaleString()} ml เรียบร้อย`);
                }}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  goal.targetMl === ml
                    ? 'bg-cyan-600 text-white shadow-sm'
                    : 'bg-white text-cyan-900 border border-cyan-200 hover:bg-cyan-100'
                }`}
              >
                {ml.toLocaleString()} ml
              </button>
            ))}
          </div>

          {/* Custom numeric target input */}
          <div className="flex items-center gap-2">
            <input
              type="number"
              inputMode="numeric"
              value={goalTargetInput}
              onChange={(e) => setGoalTargetInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveCustomGoal()}
              placeholder="ระบุเป้าหมายเอง (ml)"
              min={500}
              max={15000}
              className="w-36 px-3 py-1.5 rounded-xl border border-cyan-300 bg-white text-xs font-bold text-cyan-950 outline-none focus:border-cyan-600"
            />
            <button
              type="button"
              onClick={handleSaveCustomGoal}
              className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              ตั้งเป้าหมายเอง
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  const profile = JSON.parse(localStorage.getItem('kalguru_profile') || '{}');
                  const weight = profile.weight || 60;
                  const calculatedMl = Math.round(weight * 35);
                  const updated = { ...goal, targetMl: calculatedMl };
                  setGoal(updated);
                  setGoalTargetInput(String(calculatedMl));
                  saveWaterGoal(updated);
                  onToast(`✨ ปรับเป้าหมายตามน้ำหนัก (${weight}kg × 35ml) = ${calculatedMl.toLocaleString()} ml`);
                } catch {
                  onToast('🎯 ตั้งเป้าหมาย 2,000 ml ตามเกณฑ์มาตรฐาน');
                }
              }}
              className="text-xs font-bold text-cyan-800 bg-white hover:bg-cyan-100 px-2.5 py-1.5 rounded-xl border border-cyan-300 flex items-center gap-1 transition-colors cursor-pointer"
              title="คำนวณอัตโนมัติ (น้ำหนัก × 35 ml)"
            >
              <Sparkles size={12} className="text-cyan-600" />
              <span className="hidden sm:inline">ตามน้ำหนัก</span>
            </button>
          </div>

          {/* Customize quick-add card button amounts */}
          <div className="pt-2.5 border-t border-cyan-200/70 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-cyan-950">ปรับปริมาณน้ำในปุ่มการ์ดเอง (ml)</span>
              <button
                type="button"
                onClick={() => {
                  setQuickAmountInputs(DEFAULT_QUICK_WATER_AMOUNTS.map(String));
                  const updated = { ...goal, quickAmounts: [...DEFAULT_QUICK_WATER_AMOUNTS] };
                  setGoal(updated);
                  saveWaterGoal(updated);
                  onToast('🔄 รีเซ็ตปริมาณปุ่มลัดกลับเป็นค่าเริ่มต้นแล้ว');
                }}
                className="text-[11px] font-bold text-cyan-700 hover:text-cyan-900 cursor-pointer"
              >
                ค่าเริ่มต้น
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {quickAmountInputs.map((val, idx) => (
                <div key={`quick-input-${idx}`} className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-cyan-700">ปุ่ม {idx + 1}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={val}
                    onChange={(e) => {
                      const next = [...quickAmountInputs];
                      next[idx] = e.target.value;
                      setQuickAmountInputs(next);
                    }}
                    min={10}
                    max={5000}
                    className="w-full px-2 py-1.5 rounded-xl border border-cyan-300 bg-white text-xs font-bold text-cyan-950 outline-none focus:border-cyan-600 text-center"
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleSaveQuickAmounts}
                className="px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-black text-white text-xs font-bold transition-colors cursor-pointer"
              >
                บันทึกปริมาณปุ่มลัด
              </button>
              <button
                type="button"
                onClick={() => setShowGoalEditor(false)}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-neutral-100 text-neutral-600 border border-neutral-200 text-xs font-bold cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Hydration Progress Card */}
      <div className="bg-gradient-to-br from-cyan-600 via-sky-600 to-blue-700 rounded-3xl p-5 sm:p-6 text-white shadow-xl relative overflow-hidden">
        {/* Decorative background glow */}
        <div className="absolute inset-0 opacity-10 pointer-events-none bg-[radial-gradient(circle_at_bottom,_var(--tw-gradient-stops))] from-white via-transparent to-transparent" />

        <div className="relative z-10 flex flex-col sm:flex-row items-center justify-between gap-5">
          {/* Numbers */}
          <div className="text-center sm:text-left space-y-1.5 w-full sm:w-auto">
            <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider text-cyan-200">
                ปริมาณน้ำดื่ม{isToday ? 'วันนี้' : ` (${dateStr})`}
              </span>
              <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-bold">
                รีเซ็ตเป็นศูนย์ทุกวัน
              </span>
            </div>

            {isEditingTotal ? (
              <div className="flex items-center justify-center sm:justify-start gap-1.5 py-1 flex-wrap">
                <input
                  type="number"
                  inputMode="numeric"
                  autoFocus
                  value={totalEditInput}
                  onChange={(e) => setTotalEditInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveTotalEdit();
                    if (e.key === 'Escape') setIsEditingTotal(false);
                  }}
                  min={0}
                  max={20000}
                  className="w-28 px-3 py-1.5 rounded-xl bg-white text-cyan-950 font-black font-mono text-xl outline-none ring-2 ring-cyan-300 shadow-inner"
                  placeholder="ml"
                />
                <span className="text-sm text-cyan-100 font-bold">ml</span>
                <button
                  type="button"
                  id="water-save-total-btn"
                  onClick={handleSaveTotalEdit}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold flex items-center gap-1 shadow-sm cursor-pointer"
                >
                  <Check size={14} />
                  <span>บันทึก</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingTotal(false)}
                  className="p-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white cursor-pointer"
                  title="ยกเลิก"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div className="flex items-baseline gap-2 justify-center sm:justify-start flex-wrap">
                <button
                  type="button"
                  onClick={handleOpenTotalEditor}
                  className="text-4xl sm:text-5xl font-black font-mono hover:text-cyan-200 transition-colors cursor-pointer underline decoration-white/30 decoration-dotted underline-offset-4"
                  title="แตะเพื่อแก้ปริมาณน้ำรวมด้วยตัวเอง"
                >
                  {currentTotalMl.toLocaleString()}
                </button>
                <span className="text-base text-cyan-200 font-bold">/ {goal.targetMl.toLocaleString()} ml</span>
                <button
                  type="button"
                  id="water-edit-total-btn"
                  onClick={handleOpenTotalEditor}
                  className="px-2 py-0.5 rounded-lg bg-white/20 hover:bg-white/30 text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer self-center"
                  title="แก้ไขปริมาณน้ำด้วยตัวเอง"
                >
                  <Edit3 size={11} />
                  <span>แก้ไข</span>
                </button>
              </div>
            )}

            <p className="text-xs text-cyan-100 font-medium">
              เทียบเท่าประมาณ {glassesCount} แก้ว (250ml) • {currentTotalMl >= goal.targetMl ? '🎉 บรรลุเป้าหมายแล้ว!' : `เหลืออีก ${Math.max(0, goal.targetMl - currentTotalMl).toLocaleString()} ml`}
            </p>
          </div>

          {/* Progress Circular Pill */}
          <div className="w-24 h-24 rounded-full border-4 border-white/20 bg-white/10 backdrop-blur-md flex flex-col items-center justify-center shrink-0 shadow-inner">
            <span className="text-2xl font-black">{percent}%</span>
            <span className="text-[10px] font-bold text-cyan-200">ความคืบหน้า</span>
          </div>
        </div>

        {/* Linear Bar */}
        <div className="mt-5 w-full bg-black/20 rounded-full h-3 p-0.5 overflow-hidden border border-white/20">
          <div 
            className="h-full rounded-full bg-gradient-to-r from-cyan-300 to-white transition-all duration-500 shadow-sm"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      {/* Quick Add Buttons Grid */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider">
            กดบันทึกแบบด่วน (+ml)
          </label>
          <button
            type="button"
            onClick={() => setShowGoalEditor(true)}
            className="text-[11px] text-cyan-700 hover:text-cyan-900 font-bold flex items-center gap-1 cursor-pointer"
          >
            <Edit3 size={11} />
            <span>แก้ปริมาณปุ่ม</span>
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {quickAmounts.map((amt, idx) => {
            const icons = ['🥛', '🍶', '🫗', '🧃'];
            return (
              <button
                key={`grid-quick-${idx}`}
                type="button"
                id={`water-add-preset-${idx}-btn`}
                onClick={() => handleAddWater(amt)}
                className="p-3 rounded-2xl bg-cyan-50/70 hover:bg-cyan-100 text-cyan-900 border border-cyan-200/80 transition-all flex items-center justify-center gap-2 active:scale-95 cursor-pointer font-bold text-xs shadow-2xs"
              >
                <span>{icons[idx] || '💧'}</span>
                <span>+{amt.toLocaleString()} ml</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Undo & Custom Amount Row & Reset Day Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs border-t border-neutral-100">
        <div className="flex items-center gap-2">
          <input
            type="number"
            id="water-custom-amount-input"
            value={customAmount}
            onChange={(e) => setCustomAmount(e.target.value)}
            className="w-20 px-2.5 py-1.5 rounded-xl border border-neutral-200 text-xs font-bold text-neutral-800 outline-none focus:border-cyan-500 bg-neutral-50 focus:bg-white"
            placeholder="ml"
            min="10"
            max="3000"
          />
          <button
            type="button"
            id="water-add-custom-btn"
            onClick={() => {
              const val = parseInt(customAmount, 10);
              if (val > 0) handleAddWater(val);
            }}
            className="px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-black text-white font-bold transition-all active:scale-95 cursor-pointer"
          >
            + เติมเอง
          </button>
        </div>

        <div className="flex items-center gap-2">
          {dayLogs.length > 0 && (
            <button
              type="button"
              id="water-undo-latest-btn"
              onClick={handleUndo}
              className="text-neutral-500 hover:text-rose-600 font-bold flex items-center gap-1 transition-colors cursor-pointer py-1 px-2 rounded-lg hover:bg-neutral-50"
            >
              <RotateCcw size={13} />
              <span>ยกเลิกล่าสุด (-{dayLogs[0].amountMl}ml)</span>
            </button>
          )}

          {currentTotalMl > 0 && (
            showConfirmReset ? (
              <div className="flex items-center gap-1.5 bg-rose-50 p-1 rounded-xl border border-rose-200">
                <span className="text-[11px] text-rose-700 font-bold px-1">ยืนยันรีเซ็ตเป็น 0?</span>
                <button
                  type="button"
                  id="water-confirm-reset-btn"
                  onClick={handleResetDay}
                  className="px-2 py-0.5 rounded-lg bg-rose-600 text-white font-bold text-[11px] hover:bg-rose-700 transition-colors cursor-pointer"
                >
                  ใช่, ล้างข้อมูล
                </button>
                <button
                  type="button"
                  onClick={() => setShowConfirmReset(false)}
                  className="px-2 py-0.5 rounded-lg bg-neutral-200 text-neutral-700 font-medium text-[11px] hover:bg-neutral-300 transition-colors cursor-pointer"
                >
                  ยกเลิก
                </button>
              </div>
            ) : (
              <button
                type="button"
                id="water-reset-day-btn"
                onClick={() => setShowConfirmReset(true)}
                className="text-neutral-400 hover:text-rose-500 font-medium flex items-center gap-1 transition-colors cursor-pointer py-1 px-2 rounded-lg hover:bg-neutral-50 text-[11px]"
                title="รีเซ็ตการดื่มน้ำของวันนี้เป็น 0"
              >
                <Trash2 size={12} />
                <span>รีเซ็ตเป็น 0 ml</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Today's Log Timeline List (if any) */}
      {dayLogs.length > 0 && (
        <div className="pt-2 border-t border-neutral-100">
          <span className="text-[11px] font-bold text-neutral-400 block mb-2">
            บันทึกการดื่มน้ำ {dayLogs.length} ครั้ง ({displayDateThai}):
          </span>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {dayLogs.map((log) => {
              const timeStr = new Date(log.timestamp).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
              return (
                <div 
                  key={log.id} 
                  className="inline-flex items-center gap-1.5 bg-cyan-50/80 text-cyan-900 border border-cyan-200/60 px-2.5 py-1 rounded-xl text-xs font-semibold"
                >
                  <Clock size={11} className="text-cyan-600" />
                  <span>{timeStr} น.</span>
                  <span className="font-bold text-cyan-700">+{log.amountMl}ml</span>
                  <button
                    type="button"
                    onClick={() => {
                      deleteWaterLog(log.id);
                      setRefreshTrigger(prev => prev + 1);
                      onToast(`ลบรายการดื่มน้ำ ${log.amountMl} ml`);
                    }}
                    className="text-cyan-400 hover:text-rose-600 transition-colors ml-0.5 cursor-pointer"
                    title="ลบรายการนี้"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
