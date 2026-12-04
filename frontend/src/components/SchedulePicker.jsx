import { useCallback, useEffect, useMemo, useState } from 'react';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { bookingSettings, calendarSlots, slotClosed, dateKey } from '../utils/bookingCalendar';
import '../styles/SchedulePicker.css';

export default function SchedulePicker({ date, time, onDateChange, onTimeChange, settings, closures=[], disabled=false }) {
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
  const hours=useMemo(()=>bookingSettings(settings),[settings]);
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date(now));
  const availableFor=useCallback(key=>hours.workingDays.includes(new Date(`${key}T12:00:00Z`).getUTCDay())
    ? calendarSlots(hours).filter(slot=>!slotClosed(key,slot.value,closures,hours.slotIntervalMinutes) && new Date(`${key}T${slot.value}:00+08:00`).getTime()>now) : [],[hours,closures,now]);
  const slots=useMemo(()=>date?availableFor(date):[],[date,availableFor]);
  useEffect(()=>{if(time && date && !slots.some(slot=>slot.value===time))onTimeChange('');},[date,time,slots,onTimeChange]);
  return <div className="schedule-picker"><div className="schedule-picker-layout">
    <section aria-label="Choose appointment date"><h4>Date</h4><DatePicker inline selected={date?new Date(`${date}T12:00:00`):null} minDate={new Date(`${today}T00:00:00`)}
      filterDate={value=>!disabled && availableFor(dateKey(value)).length>0} onChange={value=>{onDateChange(value?dateKey(value):'');onTimeChange('');}}
      calendarClassName="schedule-inline-calendar" showMonthDropdown showYearDropdown dropdownMode="select" />
    </section>
    <section className="schedule-times" aria-label="Choose appointment time"><h4>Time <span>Philippine time</span></h4>
      {!date ? <p className="schedule-picker-empty">Choose a date to see available times.</p> : !slots.length ? <p className="schedule-picker-empty" role="status">No available times on this date. Choose another date.</p> : <div className="schedule-slot-grid" role="radiogroup" aria-label="Available times">{slots.map(slot=><button key={slot.value} type="button" role="radio" aria-checked={time===slot.value} disabled={disabled} className="schedule-slot" onClick={()=>onTimeChange(slot.value)}>{slot.label}</button>)}</div>}
      {date && time && <p className="schedule-picker-selection" role="status">{new Date(`${date}T12:00:00`).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'})} · {slots.find(slot=>slot.value===time)?.label}</p>}
    </section>
  </div></div>;
}
