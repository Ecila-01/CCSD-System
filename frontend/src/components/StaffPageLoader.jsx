import Sidebar from './Sidebar';
import TopBar from './TopBar';
import PageLoader from './PageLoader';
import '../styles/Dashboard.css';

export default function StaffPageLoader({ label }) {
  return <div className="dashboard-container"><Sidebar /><main className="main-content"><TopBar /><PageLoader label={label} /></main></div>;
}
