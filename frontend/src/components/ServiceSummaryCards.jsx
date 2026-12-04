import { createElement } from 'react';
import { MdOutlineDateRange, MdOutlineForum, MdOutlineAltRoute, MdOutlineWorkspacePremium, MdOutlineSchedule, MdOutlineCheckCircle } from 'react-icons/md';
import '../styles/ServiceSummaryCards.css';

const icons = { consultations: MdOutlineForum, referrals: MdOutlineAltRoute, 'good-moral': MdOutlineWorkspacePremium, schedules: MdOutlineDateRange };
export default function ServiceSummaryCards({ kind, total, pending, completed }) {
  const TotalIcon = icons[kind] || MdOutlineDateRange;
  const totalLabel = { consultations:'Total Cases', referrals:'Total Referrals', 'good-moral':'Total Requests', schedules:'Total Appointments' }[kind];
  const stats = [
    { label:totalLabel, value:total, Icon:TotalIcon, tone:'red' },
    { label:'Pending Requests', value:pending, Icon:MdOutlineSchedule, tone:'blue' },
    { label:'Completed', value:completed, Icon:MdOutlineCheckCircle, tone:'green' },
  ];
  return <dl className="service-summary-cards" aria-label="Service summary">{stats.map(({label,value,Icon,tone})=><div key={label} className="service-summary-card"><span aria-hidden="true" className={`service-summary-icon ${tone}`}>{createElement(Icon,{size:32})}</span><div><dt>{label}</dt><dd>{value}</dd></div></div>)}</dl>;
}
