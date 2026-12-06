import PageLoader from '../components/PageLoader';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import Sidebar from '../components/Sidebar';
import TopBar from '../components/TopBar';
import ServiceModal from '../components/ServiceModal'; // <-- IMPORT THE NEW MODAL
import '../styles/ManageServices.css';
import '../styles/ManagePages.css'; 
import { MdOutlineShield, MdOutlineCheckCircle, MdOutlineWarning, MdOutlinePeopleAlt } from "react-icons/md";
import AddServiceModal from '../components/AddServiceModal';
import StatusModal from '../components/StatusModal';

function ManageServices() {
  const [user, setUser] = useState(null);
  const navigate = useNavigate();

  const [services, setServices] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 5;
  const [isLoading, setIsLoading] = useState(true);
  const [viewingService, setViewingService] = useState(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingService, setEditingService] = useState(null);
  const [statusModal, setStatusModal] = useState({ 
    isOpen: false, type: 'confirm', title: '', message: '', action: null 
  });

  useEffect(() => {
    const loggedInUser = localStorage.getItem("user");
    if (!loggedInUser) navigate('/');
    else setUser(JSON.parse(loggedInUser));
  }, [navigate]);

  const fetchServices = async () => {
    try {
      const response = await axios.get(`${import.meta.env.VITE_API_URL}/api/services`);
      setServices(response.data);
      setCurrentPage(page => Math.min(page, Math.max(1, Math.ceil(response.data.length / pageSize))));
      setIsLoading(false);
    } catch (error) {
      console.error("Error fetching services:", error);
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchServices();
  }, []);

  const triggerDelete = (id) => {
    setStatusModal({
      isOpen: true,
      type: 'delete_confirm',
      title: 'Delete Service?',
      message: 'Are you sure you want to remove this service? This action cannot be undone.',
      onConfirm: () => finalDelete(id) 
    });
  };

  const finalDelete = async (id) => {
    setStatusModal({ isOpen: true, type: 'loading', title: 'Deleting...', message: 'Please wait while we remove the service.' });
    
    try {
      await axios.delete(`${import.meta.env.VITE_API_URL}/api/services/${id}`);
      
      // Close the viewing modal if it was open
      setViewingService(null); 

      // Show Success
      setStatusModal({ 
        isOpen: true, 
        type: 'success', 
        title: 'Deleted!', 
        message: 'The service has been removed',
        onConfirm: () => {
          setStatusModal({ ...statusModal, isOpen: false });
          fetchServices(); // Refresh the list
        }
      });
    } catch (error) {
      setStatusModal({ 
        isOpen: true, 
        type: 'error', 
        title: 'Error', 
        message: 'Could not delete the service. Please try again later.',
        onConfirm: () => setStatusModal({ ...statusModal, isOpen: false })
      });
    }
  };

  const handleEdit = (service) => {
      setViewingService(null); // Close the View modal
      setEditingService(service); // Open the Edit modal (with the service data)
    };

  if (!user) return null;
  const handleStatusChange = async (id, newStatus) => {
    // Show a small loading state in the status modal
    setStatusModal({ 
      isOpen: true, 
      type: 'loading', 
      title: 'Updating Status', 
      message: 'Applying changes to the service...' 
    });

    try {
      // We hit a PATCH route (which we will create next)
      await axios.patch(`${import.meta.env.VITE_API_URL}/api/services/${id}`, { status: newStatus });
      
      // Update local state immediately so the UI feels snappy
      setServices(prev => prev.map(s => s._id === id ? { ...s, status: newStatus } : s));

      // Close the loading modal after a short delay
      setTimeout(() => {
        setStatusModal({ isOpen: false });
      }, 500);

    } catch (error) {
      setStatusModal({ 
        isOpen: true, 
        type: 'error', 
        title: 'Update Failed', 
        message: 'Could not update status. Please try again.' 
      });
    }
  };
  const totalPages = Math.ceil(services.length / pageSize);
  const visibleServices = services.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  
  return (
    <div className="dashboard-container">
      <Sidebar />
      <main className="main-content">
        <TopBar />

        <section className="services-view">
          <div className="services-page-header">
            <div>
              <h2>Services</h2>
              <p>Manage all counseling center services offered to students</p>
            </div>
            <button className="new-service-btn" onClick={() => setIsAddModalOpen(true)}>
              + Add Services
            </button>
          </div>
          <div className="services-stats-row">
            <div className="service-stat-card">
              <div className="icon-box red"><MdOutlineShield size={32}/></div>
              <div className="stat-info">
                <span className="stat-label">TOTAL SERVICES</span>
                <span className="stat-number">{services.length}</span>
              </div>
            </div>
            
            <div className="service-stat-card">
              <div className="icon-box green"><MdOutlineCheckCircle size={32}/></div>
              <div className="stat-info">
                <span className="stat-label">ACTIVE</span>
                <span className="stat-number">
                  {services.filter(s => s.status?.toLowerCase() === 'active').length}
                </span>
              </div>
            </div>
            
            <div className="service-stat-card">
              <div className="icon-box yellow"><MdOutlineWarning size={32}/></div>
              <div className="stat-info">
                <span className="stat-label">INACTIVE</span>
                <span className="stat-number">
                  {services.filter(s => s.status?.toLowerCase() === 'inactive').length}
                </span>
              </div>
            </div>
          </div>
          <div className="services-table-wrapper">
            <div className="services-table-header">
              <h3>All Services <span>({services.length})</span></h3>
            </div>

            {isLoading ? (
              <PageLoader label="Loading services…" />
            ) : (
              <table className="services-table">
                <thead>
                  <tr>
                    <th>#</th><th>SERVICE NAME</th><th>DESCRIPTION</th><th>STATUS</th><th>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {services.length === 0 ? (
                    <tr><td colSpan="5" style={{ textAlign: 'center', padding: '30px', color: '#999' }}>No services found.</td></tr>
                  ) : (
                    visibleServices.map((svc, index) => (
                      <tr key={svc._id}>
                        <td className="index-col">{((currentPage - 1) * pageSize + index + 1).toString().padStart(2, '0')}</td>
                        <td className="name-col"><span className={`dot ${index % 2 === 0 ? 'dot-red' : 'dot-blue'}`}></span>{svc.name}</td>
                        <td className="desc-col">{svc.description}</td>
                        {/* Inside your services.map */}
                        <td className="status-col"> {/* Added class here */}
                          <button 
                            className={`status-toggle-btn ${svc.status?.toLowerCase()}`}
                            onClick={() => handleStatusChange(svc._id, svc.status === 'Active' ? 'Inactive' : 'Active')}
                          >
                            {svc.status || 'Active'}
                          </button>
                        </td>

                        <td className="action-col">
                          <button className="btn-view" onClick={() => setViewingService(svc)}>View</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
            
            <div className="table-footer">
              <span>Showing {services.length ? (currentPage - 1) * pageSize + 1 : 0}-{Math.min(currentPage * pageSize, services.length)} of {services.length} Services</span>
              {totalPages > 1 && <div className="pagination" aria-label="Service pages">
                <button type="button" disabled={currentPage === 1} onClick={() => setCurrentPage(page => page - 1)} aria-label="Previous page">&lt;</button>
                {Array.from({ length: totalPages }, (_, index) => <button type="button" key={index} className={currentPage === index + 1 ? 'active' : ''} onClick={() => setCurrentPage(index + 1)} aria-label={`Page ${index + 1}`} aria-current={currentPage === index + 1 ? 'page' : undefined}>{index + 1}</button>)}
                <button type="button" disabled={currentPage === totalPages} onClick={() => setCurrentPage(page => page + 1)} aria-label="Next page">&gt;</button>
              </div>}
            </div>
          </div>
        </section>
      </main>

      {/* 1. VIEW SERVICE MODAL */}
      <ServiceModal 
        service={viewingService} 
        onClose={() => setViewingService(null)} 
        onEdit={handleEdit}
        onDelete={triggerDelete} // Now triggers the professional confirmation
      />

      {/* 2. ADD SERVICE MODAL */}
      <AddServiceModal 
        isOpen={isAddModalOpen || editingService !== null} // Open if adding OR editing
        editingService={editingService} // Pass the service data!
        onClose={() => {
          setIsAddModalOpen(false);
          setEditingService(null); // Clear edit state on close
        }} 
        onSuccess={() => {
            fetchServices();
            setStatusModal({
                isOpen: true,
                type: 'success',
                title: editingService ? 'Service Updated!' : 'Service Created!',
                message: editingService ? 'The changes have been saved.' : 'Your new service is now live.',
                onConfirm: () => setStatusModal({ ...statusModal, isOpen: false })
            });
            setEditingService(null); // Clear edit state on success
        }} 
      />

      {/* 3. GLOBAL STATUS MODAL (Confirmations, Success, Errors) */}
      <StatusModal 
        isOpen={statusModal.isOpen}
        type={statusModal.type}
        title={statusModal.title}
        message={statusModal.message}
        onConfirm={statusModal.onConfirm}
        onCancel={() => setStatusModal({ ...statusModal, isOpen: false })}
      />
    </div>
  );
}

export default ManageServices;
