import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { MdClose, MdAdd, MdDeleteOutline, MdCloudUpload, MdDragIndicator, MdVisibility } from "react-icons/md";
import '../styles/ServiceModal.css'; 
import { stableFields } from '../utils/serviceFieldKeys.mjs';
import { cleanServiceFields, withAppointmentFields } from '../utils/serviceProfileFields.mjs';
import AppointmentModal from './AppointmentModal';
import { computeFormSections } from '../utils/formPages';

const AddServiceModal = ({ isOpen, onClose, onSuccess, editingService }) => {

  const [showPreview, setShowPreview] = useState(false);
  const [dragTarget, setDragTarget] = useState(null);
  // --- STATE ---
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [requiresScheduling, setRequiresScheduling] = useState(false);
  const [fields, setFields] = useState([]); 
  const [selectedFile, setSelectedFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState('');
  // 2. PRE-FILL FORM IF EDITING
  useEffect(() => {
    setShowPreview(false);
    if (editingService) {
      setName(editingService.name || '');
      setDescription(editingService.description || '');
      setRequiresScheduling(editingService.requiresScheduling || false); 
      // Load all fields directly, no more filtering out vitals!
      setFields(withAppointmentFields(cleanServiceFields(editingService.fields || [], editingService.name), editingService.requiresScheduling));
    } else {
      setName('');
      setDescription('');
      setRequiresScheduling(false); 
      setFields([]);
      setSelectedFile(null);
    }
  }, [editingService, isOpen]);

  if (!isOpen) return null;

  // --- FIELD BUILDER LOGIC ---
  const handleAddField = () => {
    setFields([...fields, { 
      name: '',       
      label: '', 
      type: 'text', 
      required: false, 
      options: [], 
      content: '' 
    }]);
    setTimeout(() => {
      const scrollArea = document.querySelector(".form-scroll-area");
      if (scrollArea) {
        scrollArea.scrollTo({
          top: scrollArea.scrollHeight,
          behavior: 'smooth'
        });
      }
    }, 100);
  };

  const handleFieldChange = (index, key, value) => {
    const updatedFields = [...fields];
    if (requiresScheduling && ['appointmentDate', 'appointmentTime', 'consultationMethod'].includes(updatedFields[index].purpose) && ['type', 'purpose', 'required'].includes(key)) return;
    if (key === 'options') {
      updatedFields[index][key] = value.split(',').map(opt => opt.trim());
    } else {
      if (key === 'type') updatedFields[index].purpose = '';
      updatedFields[index][key] = value;
    }
    setFields(updatedFields);
  };

  const handleRemoveField = (index) => {
    if (requiresScheduling && ['appointmentDate', 'appointmentTime', 'consultationMethod'].includes(fields[index].purpose)) return;
    setFields(fields.filter((_, i) => i !== index));
  };

  // ✅ NEW: Smart Insert Function
  const insertQuestion = index => setFields(current => {
    const updated = [...current];
    updated.splice(index, 0, { name: '', label: '', type: 'text', required: false, options: [], content: '' });
    return updated;
  });

  const moveQuestion = (from, to) => {
    if (!Number.isInteger(from) || from === to || from < 0 || to < 0 || to >= fields.length) return;
    setFields(current => {
      const updated = [...current];
      updated.splice(to, 0, updated.splice(from, 1)[0]);
      return updated;
    });
    setDragTarget(null);
  };

  // --- SUBMIT LOGIC ---
  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSaveError('');
    try {
    const finalFields = stableFields(withAppointmentFields(cleanServiceFields(fields, name), requiresScheduling), { nextFieldNumber: editingService?.nextFieldNumber || 1, existing: editingService?.fields || [] }).fields;

    const formData = new FormData();
    formData.append('name', name);
    formData.append('description', description);
    formData.append('requiresScheduling', requiresScheduling);
    formData.append('fields', JSON.stringify(finalFields)); 
    if (selectedFile) formData.append('image', selectedFile);

      const url = editingService 
        ? `${import.meta.env.VITE_API_URL}/api/services/${editingService._id}`
        : `${import.meta.env.VITE_API_URL}/api/services`;
      
      const method = editingService ? 'patch' : 'post';

      await axios[method](url, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      
      onSuccess();
      onClose();
    } catch (error) {
      console.error("Save error:", error);
      setSaveError(error.response?.data?.message || error.message || 'Unable to save this service. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 3. DYNAMIC UI LABELS
  const isEditing = !!editingService;

  const miniBtnStyle = {
    padding: '4px 8px', background: '#fff', border: '1px solid #cbd5e1',
    color: '#475569', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: 'bold'
  };
  const previewService = {
    name: name.trim() || 'Untitled service',
    description,
    requiresScheduling,
    fields: withAppointmentFields(cleanServiceFields(fields, name), requiresScheduling).map((field, index) => ({ ...field, name: field.name || `preview_${index}` })),
  };
  const pageStarts = new Map();
  let fieldOffset = 0;
  computeFormSections(fields).forEach((page, pageIndex) => {
    if (pageIndex > 0) pageStarts.set(fieldOffset, pageIndex + 1);
    fieldOffset += page.length;
  });
  return (
    <>
    <div className="service-modal-overlay">
      <div className="service-modal-card add-service-card">
        
        <div className="modal-header bg-red" style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center', 
          position: 'relative', // Ensures button positioning context
          padding: '15px 20px' 
        }}>
          <h2 style={{ margin: 0, fontSize: '18px', color: 'white' }}>
            {isEditing ? `EDITING: ${name.toUpperCase()}` : "CREATE NEW SERVICE"}
          </h2>
          <button 
            type="button" 
            className="close-btn" 
            onClick={onClose}
            style={{ 
              background: 'transparent', 
              border: 'none', 
              color: 'white', 
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '5px'
            }}
          >
            <MdClose size={28} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form-wrapper">
          {saveError && <p className="client-auth-error" role="alert">{saveError}</p>}
          <div className="modal-body">
            
            <div className="form-section">
              <h3 className="section-title">Basic Information</h3>
              <div className="input-group">
                <label>SERVICE NAME *</label>
                <input 
                  type="text" required placeholder="e.g. CAREER PLACEMENT"
                  value={name} onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label>DESCRIPTION *</label>
                <textarea 
                  required rows="3" placeholder="Briefly describe what this service provides..."
                  value={description} onChange={(e) => setDescription(e.target.value)}
                ></textarea>
              </div>
              <div className="input-group">
                <label>APPOINTMENT SETTINGS</label>
                <div className="checkbox-group" style={{ 
                    marginTop: '5px', 
                    padding: '10px 15px', 
                    background: '#f8f9fa', 
                    borderRadius: '8px', 
                    border: '1px solid #ddd' 
                }}>
                  <input 
                    type="checkbox" 
                    id="req-scheduling"
                    checked={requiresScheduling} 
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setRequiresScheduling(enabled);
                      setFields(current => enabled ? withAppointmentFields(current, true) : current.filter(field => !['consultationMethod', 'appointmentDate', 'appointmentTime'].includes(field.purpose)));
                    }}
                    style={{ width: 'auto', marginRight: '10px' }}
                  />
                  <label htmlFor="req-scheduling" style={{ fontWeight: 'normal', color: '#333' }}>
                    This service requires a calendar appointment (Date & Time).
                  </label>
                </div>
              </div>
              <div className="input-group">
                <label>SERVICE IMAGE *</label>
                <div className="image-upload-container">
                  <label className="upload-placeholder">
                    <MdCloudUpload size={30} />
                    <span>{selectedFile ? selectedFile.name : "Click to upload service image"}</span>
                    <input 
                      type="file" 
                      accept="image/*" 
                      required={!isEditing} 
                      onChange={(e) => setSelectedFile(e.target.files[0])} 
                    />
                  </label>
                </div>
                <p className="file-hint">Recommended size: 800×400px</p>
              </div>
            </div>
            
            <hr className="divider" />

            <div className="form-section">
              <div className="section-header-row">
                <h3 className="section-title">Custom Form Fields</h3>
              </div>

            {fields.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0' }}>
                <p style={{ color: '#666', marginBottom: '15px' }}>
                  No custom questions yet. Click below to start building!
                </p>
                <button 
                  type="button" 
                  onClick={handleAddField}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '12px 24px',
                    background: '#fce4e4',
                    color: '#c00000',
                    border: '2px dashed #c00000',
                    borderRadius: '8px',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  onMouseOver={(e) => e.currentTarget.style.background = '#f8d7d7'}
                  onMouseOut={(e) => e.currentTarget.style.background = '#fce4e4'}
                >
                  <MdAdd size={20} /> Add First Question
                </button>
              </div>
            ) : (
            <div className="fields-editor-list">
                {fields.map((field, index) => {
                
                return (
                    <React.Fragment key={index}>
                    
                    {pageStarts.has(index) && (
                        <div className="auto-page-divider">
                        <span>PAGE {pageStarts.get(index)} STARTS HERE</span>
                        </div>
                    )}

                    <div className={`field-editor-box ${dragTarget === index ? 'field-drop-target' : ''}`}
                      onDragOver={event => { event.preventDefault(); setDragTarget(index); }}
                      onDragLeave={() => setDragTarget(null)}
                      onDrop={event => { event.preventDefault(); const source = event.dataTransfer.getData('application/x-ccsd-question'); if (source !== '') moveQuestion(Number(source), index); setDragTarget(null); }}>
                        <div className="editor-row">
                        <button type="button" className="field-drag-handle" draggable aria-label={`Drag question ${index + 1} to reorder`}
                          onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('application/x-ccsd-question', String(index)); }}
                          onDragEnd={() => setDragTarget(null)}><MdDragIndicator size={22} /></button>
                        <div className="input-group flex-2">
                            <label>QUESTION / LABEL</label>
                            <input 
                            type="text" required placeholder="e.g. What is your preferred date?"
                            value={field.label} onChange={(e) => handleFieldChange(index, 'label', e.target.value)}
                            />
                        </div>
                        
                        <div className="input-group flex-1">
                            <label>FIELD TYPE</label>
                            <select 
                            value={field.type} disabled={requiresScheduling && ['consultationMethod', 'appointmentDate', 'appointmentTime'].includes(field.purpose)} onChange={(e) => handleFieldChange(index, 'type', e.target.value)}
                            >
                            <option value="text">Short Answer</option>
                            <option value="textarea">Paragraph</option>
                            <option value="email">Email</option>
                            <option value="date">Date Picker</option>
                            <option value="time">Time Picker</option>
                            <option value="select">Dropdown Menu</option>
                            <option value="info">Information Box</option>
                            </select>
                        </div>
                        <button type="button" className="btn-remove-field" disabled={requiresScheduling && ['consultationMethod', 'appointmentDate', 'appointmentTime'].includes(field.purpose)} title={requiresScheduling && ['consultationMethod', 'appointmentDate', 'appointmentTime'].includes(field.purpose) ? 'Turn off appointment settings to remove these questions.' : 'Remove question'} onClick={() => handleRemoveField(index)}>
                            <MdDeleteOutline size={20} />
                        </button>
                        </div>

                        {['date', 'time'].includes(field.type) && <div className="input-group">
                          <label htmlFor={`field-purpose-${index}`}>USE THIS FIELD FOR</label>
                          <select id={`field-purpose-${index}`} value={field.purpose || ''} disabled={requiresScheduling && ['appointmentDate', 'appointmentTime'].includes(field.purpose)} onChange={e => handleFieldChange(index, 'purpose', e.target.value)}>
                            <option value="">Service question</option>
                            <option value={field.type === 'date' ? 'appointmentDate' : 'appointmentTime'}>{field.type === 'date' ? 'Appointment date' : 'Appointment time'}</option>
                          </select>
                        </div>}

                        {field.type === 'select' && (
                          <div className="input-group options-input">
                            <label>
                              DROPDOWN OPTIONS 
                              {field.isSystemLinked && <span style={{color: '#1a73e8', marginLeft: '5px'}}>(Linked to Live Database)</span>}
                            </label>
                            <input 
                              type="text" 
                              required 
                              placeholder={field.isSystemLinked ? "Automatically managed by system..." : "e.g. Morning, Afternoon, Evening"}
                              value={field.isSystemLinked ? "" : (field.options || []).join(', ')} 
                              onChange={(e) => !field.isSystemLinked && handleFieldChange(index, 'options', e.target.value)}
                              disabled={!!field.isSystemLinked} // ✅ Gray out the box
                              style={field.isSystemLinked ? { backgroundColor: '#f1f5f9', cursor: 'not-allowed' } : {}}
                            />
                          </div>
                        )}

                        {field.type === 'info' && (
                        <div className="input-group info-input">
                            <label>INFORMATION TEXT</label>
                            <textarea 
                            required rows="3" placeholder="Type the instructions or information here..."
                            value={field.content || ''} 
                            onChange={(e) => handleFieldChange(index, 'content', e.target.value)}
                            ></textarea>
                        </div>
                        )}

                        {/* ✅ UPDATED: Flex row to hold the checkbox AND the insert button */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '15px', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                          <div className="checkbox-group" style={{ margin: 0 }}>
                            <input 
                                type="checkbox" id={`req-${index}`}
                                checked={field.required} disabled={requiresScheduling && ['consultationMethod', 'appointmentDate', 'appointmentTime'].includes(field.purpose)} onChange={(e) => handleFieldChange(index, 'required', e.target.checked)}
                            />
                            <label htmlFor={`req-${index}`}>Make this field required</label>
                          </div>
                          
                          {/* 🌟 THE NEW INSERT MENU 🌟 */}
                          <div className="field-order-actions">
                            <button type="button" onClick={() => moveQuestion(index, index - 1)} disabled={index === 0} style={miniBtnStyle} aria-label={`Move question ${index + 1} up`}>↑</button>
                            <button type="button" onClick={() => moveQuestion(index, index + 1)} disabled={index === fields.length - 1} style={miniBtnStyle} aria-label={`Move question ${index + 1} down`}>↓</button>
                            <button type="button" onClick={() => insertQuestion(index)} style={miniBtnStyle}>+ Above</button>
                            <button type="button" onClick={() => insertQuestion(index + 1)} style={miniBtnStyle}>+ Below</button>
                          </div>
                        </div>

                    </div>
                    </React.Fragment>
                );
                })}
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: '20px', paddingBottom: '20px' }}>
                    <button 
                      type="button" 
                      onClick={handleAddField}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '12px 24px',
                        background: '#f8f9fa',
                        color: '#c00000',
                        border: '2px dashed #c00000',
                        borderRadius: '8px',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        width: '100%',
                        justifyContent: 'center',
                        transition: 'all 0.2s'
                      }}
                      onMouseOver={(e) => e.currentTarget.style.background = '#fce4e4'}
                      onMouseOut={(e) => e.currentTarget.style.background = '#f8f9fa'}
                    >
                      <MdAdd size={20} /> Add Another Question
                    </button>
                  </div>
            </div>
            )}
            </div>

          </div>

          <div className="modal-footer">
            <button type="button" className="btn-preview" onClick={() => setShowPreview(true)} disabled={isSubmitting}>
              <MdVisibility size={18} /> Preview Form
            </button>
            <div className="service-save-actions">
              <button type="button" className="btn-cancel" onClick={onClose} disabled={isSubmitting}>Cancel</button>
              <button type="submit" className="btn-save" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : (isEditing ? 'Update Service' : 'Save Service')}
              </button>
            </div>
          </div>
        </form>



      </div>
    </div>
    {showPreview && <AppointmentModal isOpen onClose={() => setShowPreview(false)} service={previewService} preview />}
    </>
  );
};

export default AddServiceModal;
