import { useState, useEffect, useCallback, useRef } from "react";
import campusImg from "../assets/facade.webp";
import Hero from "../components/Hero";
import AppointmentModal from "../components/AppointmentModal";
import "../styles/Services.css";
import ServiceCard from "../components/ServiceCard";

function Services() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true); // Added loading state
  const [error,setError]=useState('');
  const pending=useRef(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedService, setSelectedService] = useState(null);

  const fetchServices=useCallback(async()=>{
    pending.current?.abort();
    const controller=new AbortController();pending.current=controller;
    setLoading(true);setError('');
    const timer=setTimeout(()=>controller.abort('timeout'),15000);
    try {
      const response=await fetch(import.meta.env.VITE_API_URL+'/api/services',{signal:controller.signal});
      if(!response.ok)throw Error('Service request failed');
      const data=await response.json();
      if(!Array.isArray(data))throw Error('Invalid services response');
      if(!controller.signal.aborted)setServices(data);
    }catch {
      if(!controller.signal.aborted||controller.signal.reason==='timeout')setError('We couldn’t load the services. Please check your connection and try again.');
    }finally {
      clearTimeout(timer);
      if(!controller.signal.aborted||controller.signal.reason==='timeout')setLoading(false);
    }
  },[]);
  useEffect(()=>{fetchServices();return()=>pending.current?.abort();},[fetchServices]);
  const activeServices=services.filter(service=>service.status?.toLowerCase()==='active');

  const handleOpenModal = (service) => {
    setSelectedService(service);
    setIsModalOpen(true);
  };

  return (
    <div className="servicesPage">
      <Hero
        background={campusImg}
        title="OUR SERVICES"
        subtitle="Guidance, Support, and Development for Every UB Student"
      />

      <section className="servicesSection">
        <div className="servicesContainer">
          <div className="servicesHeader">
            <h2>CCSD SERVICES OFFERS:</h2>
          </div>

          {loading ? (
            <div className="servicesGrid">
              {[1, 2, 3].map((n) => (
                <div key={n} className="skeleton-card">
                  <div className="skeleton-text-block">
                    <div className="skeleton-title"></div>
                    <div className="skeleton-line"></div>
                    <div className="skeleton-line short"></div>
                    <div className="skeleton-button"></div>
                  </div>
                  <div className="skeleton-image"></div>
                </div>
              ))}
            </div>
          ) : error ? <div role="alert"><p>{error}</p><button type="button" onClick={fetchServices}>Retry</button></div> : !activeServices.length ? <p role="status">There are no active services listed at the moment. Please contact CCSD for assistance.</p> : (
            <div className="servicesGrid">
              {activeServices
                .map((service) => (
                  <ServiceCard 
                    key={service._id} 
                    service={service} 
                    onClick={() => handleOpenModal(service)} 
                  />
                ))
              }
            </div>
          )}
        </div>
      </section>

      {/* The Dynamic Modal */}
      {isModalOpen && (
        <AppointmentModal 
          isOpen={isModalOpen} 
          onClose={() => setIsModalOpen(false)} 
          service={selectedService} 
        />
      )}
    </div>
  );
}

export default Services;