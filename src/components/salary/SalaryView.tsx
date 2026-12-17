import React, { useMemo, useState } from 'react';
import { FileText, Download, Printer } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';
import { useApp } from '../../context/AppContext';
import { LegacySalaryView } from './LegacySalaryView';

type Period = 'month' | 'lastMonth' | 'year' | 'custom' | 'all';

const periods: { value: Period; label: string }[] = [
  { value: 'month', label: 'This Month' },
  { value: 'lastMonth', label: 'Last Month' },
  { value: 'year', label: 'This Year' },
  { value: 'custom', label: 'Custom Date' },
  { value: 'all', label: 'All Time' },
];

const money = (amount: number) => Number(amount).toLocaleString('en-LK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const dateKey = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

function getRange(period: Period): [string, string] {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: 'numeric',
  }).formatToParts(new Date());
  const year = Number(parts.find(p => p.type === 'year')?.value);
  const month = Number(parts.find(p => p.type === 'month')?.value) - 1;
  if (period === 'month') return [dateKey(year, month, 1), dateKey(year, month + 1, 0)];
  if (period === 'lastMonth') return [dateKey(year, month - 1, 1), dateKey(year, month, 0)];
  if (period === 'year') return [dateKey(year, 0, 1), dateKey(year, 11, 31)];
  return ['', ''];
}

export const SalaryView: React.FC = () => {
  const { employees, employeesLoading, salaries, salariesLoading, currentUser, offlineMode } = useApp();
  type Payment = (typeof salaries)[number];
  const [tab, setTab] = useState<'payments' | 'documents'>('payments');
  const [employee, setEmployee] = useState('');
  const [period, setPeriod] = useState<Period>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [from, to] = period === 'custom' ? [customFrom, customTo] : getRange(period);

  const people = useMemo(() => {
    const names = new Map<string, string>();
    // Preserve historical employees, then prefer current registered names.
    salaries.forEach(s => names.set(s.employeeId, s.employeeName));
    employees.forEach(e => names.set(e.id, e.name));
    return Array.from(names.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [employees, salaries]);

  const rows = useMemo(() => salaries.filter(s =>
    (!employee || s.employeeId === employee) &&
    (!from || s.date >= from) && (!to || s.date <= to)
  ).sort((a, b) => b.date.localeCompare(a.date)), [salaries, employee, from, to]);

  const sum = (data: Payment[]) => data.reduce((n, s) => n + Math.round(Number(s.amount) * 100), 0) / 100;
  const total = sum(rows);
  const loading = salariesLoading || employeesLoading;
  const valid = !loading && (period !== 'custom' || Boolean(from && to)) && (!from || !to || from <= to);
  const allowed = currentUser?.role === 'Admin' && !offlineMode;
  const employeeName = people.find(([id]) => id === employee)?.[1] || 'Selected employee';
  const reportTitle = employee ? 'Individual Salary Report' : 'Combined Salary Report';
  const rangeLabel = `${from || 'All dates'} to ${to || 'All dates'}`;
  const btn = 'inline-flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-white px-4 py-2.5 text-sm font-bold text-gray-800 hover:bg-amber-50 disabled:opacity-40 disabled:cursor-not-allowed';
  const field = 'w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900';
  const active = ' !bg-[#900910] !text-white';

  const pdf = (print: boolean, payment?: Payment) => {
    if (!allowed || !valid || (!payment && !rows.length)) return;
    const data = payment ? [payment] : rows;
    const doc = new jsPDF();
    doc.setTextColor(144, 9, 16);
    doc.setFontSize(19);
    doc.text("Amma's Family Restaurant", 14, 20);
    doc.setTextColor(40);
    doc.setFontSize(13);
    doc.text(payment ? 'Salary Payment Slip' : reportTitle, 14, 30);
    doc.setFontSize(10);
    const details = doc.splitTextToSize(payment
      ? `Employee: ${payment.employeeName}`
      : `Employee: ${employee ? employeeName : 'All employees'} | Payment dates: ${rangeLabel}`, 180);
    doc.text(details, 14, 38);
    autoTable(doc, {
      startY: 43 + details.length * 5,
      head: [['Employee', 'Payment date', 'Reference', 'Amount (LKR)', 'Notes']],
      body: data.map(s => [s.employeeName, s.date, s.id, money(s.amount), s.notes || '']),
      foot: [['Total paid', '', '', money(sum(data)), '']],
      showFoot: 'lastPage',
      styles: { fontSize: 9, overflow: 'linebreak' },
      headStyles: { fillColor: [144, 9, 16] },
      footStyles: { fillColor: [144, 9, 16] },
      columnStyles: { 3: { halign: 'right' } },
    });
    if (print) {
      doc.autoPrint();
      const url = doc.output('bloburl');
      if (!window.open(String(url), '_blank')) {
        void Swal.fire('Print unavailable', 'Allow pop-ups or download the PDF and print it.', 'warning');
      }
    } else {
      doc.save(payment ? `salary-slip-${payment.id}.pdf` : `salary-report-${employee ? 'individual' : 'all'}.pdf`);
    }
  };

  const excel = () => {
    if (!allowed || !valid || !rows.length) return;
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet(rows.map(s => ({
      Employee: s.employeeName, Date: s.date, Reference: s.id,
      'Amount (LKR)': Number(s.amount), Notes: s.notes || '',
    })));
    XLSX.utils.sheet_add_aoa(sheet, [['Total paid', '', '', total]], { origin: -1 });
    sheet['!cols'] = [{ wch: 28 }, { wch: 15 }, { wch: 42 }, { wch: 20 }, { wch: 45 }];
    XLSX.utils.book_append_sheet(book, sheet, 'Salary payments');
    XLSX.writeFile(book, `salary-report-${employee ? 'individual' : 'all'}.xlsx`);
  };

  if (!allowed) return <div className="p-6">Salary management requires online administrator access.</div>;

  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <div className="flex flex-wrap gap-2 px-6 pt-6">
        <button type="button" className={btn + (tab === 'payments' ? active : '')} onClick={() => setTab('payments')}>Salary Payments</button>
        <button type="button" className={btn + (tab === 'documents' ? active : '')} onClick={() => setTab('documents')}><FileText size={16} /> Documents & Reports</button>
      </div>
      <div hidden={tab !== 'payments'}><LegacySalaryView /></div>
      {tab === 'documents' && (
        <section className="space-y-5 p-6 text-gray-900">
          <h1 className="font-serif text-xl font-black">Salary Documents & Reports</h1>
          <div className="space-y-4 rounded-2xl border border-amber-100 bg-white p-5 shadow-sm">
            <label className="block text-sm font-bold">
              Employee
              <select className={field} value={employee} onChange={e => setEmployee(e.target.value)}>
                <option value="">All employees</option>
                {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <div className="space-y-2">
              <p className="text-sm font-bold">Report period</p>
              <div className="flex flex-wrap gap-2">
                {periods.map(p => <button key={p.value} type="button" aria-pressed={period === p.value} className={btn + (period === p.value ? active : '')} onClick={() => setPeriod(p.value)}>{p.label}</button>)}
              </div>
            </div>
            {period === 'custom' && (
              <div className="grid gap-4 md:grid-cols-2">
                <label className="text-sm font-bold">From date<input className={field} type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} /></label>
                <label className="text-sm font-bold">To date<input className={field} type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} /></label>
              </div>
            )}
            {!valid && <p className="text-sm text-red-700">{loading ? 'Loading employee and salary records…' : !from || !to ? 'Select both dates.' : 'From date must not exceed to date.'}</p>}
            <div className="rounded-xl bg-amber-50 p-4">
              <p className="font-bold">{reportTitle}</p>
              <p className="text-sm text-gray-600">{rangeLabel}</p>
              <p className="mt-2 font-bold">{rows.length} {rows.length === 1 ? 'payment' : 'payments'} · LKR {money(total)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn + active} disabled={!valid || !rows.length} onClick={() => pdf(false)}><Download size={16} /> Download PDF</button>
              <button type="button" className={btn} disabled={!valid || !rows.length} onClick={excel}>Export Excel</button>
              <button type="button" className={btn} disabled={!valid || !rows.length} onClick={() => pdf(true)}><Printer size={16} /> Print report</button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-amber-100 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-amber-50"><tr>{['Employee', 'Date', 'Amount (LKR)', 'Notes', 'Salary slip'].map(h => <th className="p-3" key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {valid && rows.map(s => (
                  <tr key={s.id} className="border-t border-gray-100">
                    <td className="p-3">{s.employeeName}</td>
                    <td className="p-3">{s.date}</td>
                    <td className="p-3">{money(s.amount)}</td>
                    <td className="p-3">{s.notes || '—'}</td>
                    <td className="p-3"><div className="flex gap-2">
                      <button type="button" className={btn} title="Download salary slip" aria-label={`Download salary slip for ${s.employeeName}`} onClick={() => pdf(false, s)}><Download size={16} /></button>
                      <button type="button" className={btn} title="Print salary slip" aria-label={`Print salary slip for ${s.employeeName}`} onClick={() => pdf(true, s)}><Printer size={16} /></button>
                    </div></td>
                  </tr>
                ))}
                {(!valid || !rows.length) && <tr><td colSpan={5} className="p-4 text-gray-500">{loading ? 'Loading records…' : !valid ? 'Select a valid date range.' : 'No salary records found for this selection.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
