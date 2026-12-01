import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useParams, useBlocker } from 'react-router-dom';
import { ArrowLeft, Trash2, Save } from 'lucide-react';
import { toast } from 'react-hot-toast';
import NavigationWarningModal from '../../components/NavigationWarningModal';
import SelectDropdown from '../../components/SelectDropdown';
import WholeNumberInput from '../../components/WholeNumberInput';
import { formatWhole } from '../../utils/formatMoney';
import DateInput from '../../components/DateInput';

const AddAccountEntryForm = () => {
  const { slug, type, id } = useParams(); // type => 'maal' | 'jama'; id present when editing
  const navigate = useNavigate();
  const isEditing = Boolean(id);

  const [formData, setFormData] = useState({
    date: '',
    invoiceNumber: '',
    txnType: '',
    amount: '',
    remark: '',
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [originalFormData, setOriginalFormData] = useState(null);

  // Link to Invoice state (Jama entries only)
  const [linkToInvoice, setLinkToInvoice] = useState(false);
  const [unpaidInvoices, setUnpaidInvoices] = useState([]);
  const [linkedInvoiceId, setLinkedInvoiceId] = useState('');
  const savedRef = useRef(false);

  // Load existing entry when editing
  useEffect(() => {
    if (!isEditing) return;
    const load = async () => {
      try {
        // CHG-026: `id` is the ledger ROW id (a number is not unique), always together with this customer
        const data = await (type === 'maal'
          ? window.api.invoke('customers:maalGet', { id, customer_id: slug })
          : window.api.invoke('customers:txnGet', id));
        if (data?.error) {
          toast.error(data.error);
          savedRef.current = true;
          navigate(`/accounts/customers/${slug}`);
          return;
        }
        setFormData({
          date: data.date || data.invoice_date || '',
          invoiceNumber: data.invoice_number || '',
          txnType: data.txn_type || '',
          amount: data.amount || data.grand_total || '',
          remark: data.remark || '',
        });
        setOriginalFormData({
          date: data.date || data.invoice_date || '',
          invoiceNumber: data.invoice_number || '',
          txnType: data.txn_type || '',
          amount: String(data.amount || data.grand_total || ''),
          remark: data.remark || '',
        });
      } catch (err) {
        console.error('Load entry error', err);
      }
    };
    load();
  }, [id, isEditing, type]);

  // Fetch unpaid invoices for Link to Invoice feature
  useEffect(() => {
    if (slug && type === 'jama' && !isEditing) {
      window.api.invoiceGetUnpaid(slug).then(setUnpaidInvoices).catch(() => setUnpaidInvoices([]));
    } else {
      setUnpaidInvoices([]);
      setLinkToInvoice(false);
      setLinkedInvoiceId('');
    }
  }, [slug, type, isEditing]);

  // Unsaved changes detection
  const isDirty = useMemo(() => {
    if (!isEditing) {
      return formData.date !== '' || formData.amount !== '' || formData.invoiceNumber !== '' || formData.txnType !== '' || formData.remark !== '';
    }
    if (!originalFormData) return false;
    return formData.date !== originalFormData.date
      || formData.invoiceNumber !== originalFormData.invoiceNumber
      || formData.txnType !== originalFormData.txnType
      || String(formData.amount) !== String(originalFormData.amount)
      || formData.remark !== originalFormData.remark;
  }, [formData, originalFormData, isEditing]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    !savedRef.current && isDirty && currentLocation.pathname !== nextLocation.pathname
  );

  useEffect(() => {
    const handler = (e) => { if (!savedRef.current && isDirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const validateForm = () => {
    const newErrors = {};
    if (!formData.date) newErrors.date = 'Date is required';
    if (!formData.amount) {
      newErrors.amount = 'Amount is required';
    } else if (Number(formData.amount) <= 0) {
      newErrors.amount = 'Amount must be greater than 0';
    }

    if (type === 'maal') {
      if (!formData.invoiceNumber) newErrors.invoiceNumber = 'Invoice number is required';
    } else if (!formData.txnType) {
      newErrors.txnType = 'Transaction type is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const payload = {
        customer_id: slug,
        date: formData.date,
        amount: Number(formData.amount),
        remark: formData.remark,
      };
      let channel;
      if (type === 'maal') {
        channel = isEditing ? 'customers:maalUpdate' : 'customers:maalCreate';
        payload.invoice_number = formData.invoiceNumber;
      } else {
        channel = isEditing ? 'customers:txnUpdate' : 'customers:txnCreate';
        payload.txn_type = formData.txnType;
        // Link to invoice support
        if (linkToInvoice && linkedInvoiceId) {
          payload.linked_invoice_id = linkedInvoiceId;
          if (!payload.remark) payload.remark = `Invoice ${linkedInvoiceId}`;
        }
      }
      // Edit: the backend finds the entry by its row id (+ customer in the payload)
      const editPayload = isEditing ? { id, ...payload } : payload;
      const result = await window.api.invoke(channel, editPayload);

      // Explicit success check - only proceed if backend confirms success
      if (!result || result.error || result.success === false) {
        toast.error(result?.error || 'An error occurred while saving. Please try again.');
        return; // Keep data, do NOT navigate
      }

      // Only on confirmed success
      toast.success(isEditing ? 'Entry updated successfully' : 'Entry added successfully');
      savedRef.current = true;
      navigate(`/accounts/customers/${slug}`);
    } catch (err) {
      toast.error('An error occurred while saving. Please try again.');
      console.error('Error saving entry:', err);
      // Keep data, do NOT navigate
    } finally {
      setSubmitting(false);
    }
  };

  // Delete existing entry
  const handleDelete = async () => {
    if (!isEditing) return;

    setDeleting(true);
    try {
      const channel = type === 'maal' ? 'customers:maalDelete' : 'customers:txnDelete';
      const result = await window.api.invoke(channel, type === 'maal' ? { id, customer_id: slug } : id);

      // Explicit success check
      if (!result || result.error || result.success === false) {
        toast.error(result?.error || 'An error occurred while deleting. Please try again.');
        return; // Keep UI state, do NOT navigate
      }

      // Only on confirmed success
      toast.success('Entry deleted successfully');
      setShowDeleteModal(false);
      savedRef.current = true;   // the unsaved-changes guard must not block the navigation that follows a confirmed delete
      navigate(`/accounts/customers/${slug}`);
    } catch (err) {
      toast.error('An error occurred while deleting. Please try again.');
      console.error('Delete error:', err);
      // Keep UI state, do NOT navigate
    } finally {
      setDeleting(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const isMaal = type === 'maal';
  const entryLabel = isMaal ? 'Maal' : 'Jama';
  const categoryLabel = isMaal ? 'Customer Debit (Maal)' : 'Customer Credit (Jama)';

  return (
    <div className="min-h-screen bg-[#F7F9FB]">
      {/* ─── Top Bar ─── */}
      <header className="bg-[#F7F9FB] flex items-center gap-4 px-8 py-5">
        <button
          onClick={() => navigate(`/accounts/customers/${slug}`)}
          className="flex items-center gap-2 text-[#434655] hover:text-[#004AC6] transition-colors group cursor-pointer"
        >
          <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
          <span className="text-sm font-medium">Back to Customer Account</span>
        </button>
        <div className="bg-[#ECEEF0] h-6 w-[1px]"></div>
        <h1 className="text-lg font-bold text-[#191C1E]">
          {isEditing ? 'Edit' : 'Add'} {entryLabel} Entry
        </h1>
      </header>

      {/* ─── Content Canvas ─── */}
      <main className="flex flex-col items-center px-4 py-8 md:py-12">
        {/* Form Container */}
        <div className="w-full max-w-xl bg-white rounded-xl shadow-sm border border-[#C3C6D7]/10 overflow-hidden">
          {/* Gradient Accent Bar */}
          <div className="h-1.5 rounded-t-xl" style={{ background: 'linear-gradient(135deg, #004AC6 0%, #2563EB 100%)' }}></div>

          <form onSubmit={handleSubmit} className="p-8 md:p-10 space-y-8">
            {/* Header Info */}
            <div className="mb-2 border-b border-[#ECEEF0] pb-6">
              <p className="text-[10px] font-semibold uppercase text-[#434655] tracking-widest mb-1">Transaction Category</p>
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold text-[#191C1E] tracking-tight">{categoryLabel}</h2>
                <span className="px-3 py-1 bg-[#004AC6]/10 text-[#004AC6] text-xs font-bold rounded-full">
                  {isEditing ? 'Edit Voucher' : 'New Voucher'}
                </span>
              </div>
            </div>

            {/* Form Fields Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Date */}
              <div className="space-y-2">
                <label htmlFor="addaccount-date" className="block text-[10px] font-semibold uppercase text-[#434655] tracking-wider mb-1.5 ml-1">
                  Date <span className="text-[#BA1A1A]">*</span>
                </label>
                <DateInput id="addaccount-date"
                  name="date"
                  value={formData.date}
                  onChange={handleChange}
                  className={`w-full bg-[#F2F4F6] border-none rounded-lg px-3 py-2.5 text-sm font-medium focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all outline-none ${errors.date ? 'ring-2 ring-[#BA1A1A]/30' : ''}`}
                />
                {errors.date && <p className="text-xs text-[#BA1A1A] mt-1.5 ml-1">{errors.date}</p>}
              </div>

              {/* Transaction Type (Jama) or Invoice Number (Maal) */}
              {isMaal ? (
                <div className="space-y-2">
                  <label htmlFor="addaccount-invoice-number" className="block text-[10px] font-semibold uppercase text-[#434655] tracking-wider mb-1.5 ml-1">
                    Invoice Number <span className="text-[#BA1A1A]">*</span>
                  </label>
                  <input id="addaccount-invoice-number"
                    type="text"
                    name="invoiceNumber"
                    value={formData.invoiceNumber}
                    onChange={handleChange}
                    className={`w-full bg-[#F2F4F6] border-none rounded-lg px-3 py-2.5 text-sm font-medium focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all outline-none ${errors.invoiceNumber ? 'ring-2 ring-[#BA1A1A]/30' : ''}`}
                    placeholder="Enter invoice number"
                    autoComplete="off"
                  />
                  {errors.invoiceNumber && <p className="text-xs text-[#BA1A1A] mt-1.5 ml-1">{errors.invoiceNumber}</p>}
                </div>
              ) : (
                <div className="space-y-2">
                  <label htmlFor="addaccount-transaction-type" className="block text-[10px] font-semibold uppercase text-[#434655] tracking-wider mb-1.5 ml-1">
                    Transaction Type <span className="text-[#BA1A1A]">*</span>
                  </label>
                  <SelectDropdown id="addaccount-transaction-type"
                    name="txnType"
                    value={formData.txnType}
                    onChange={handleChange}
                    placeholder="Select Transaction Type"
                    options={['Cash', 'UPI', 'Transfer', 'RTGS']}
                    error={errors.txnType}
                  />
                </div>
              )}

              {/* Link to Invoice (Jama entries only, create mode) */}
              {!isMaal && !isEditing && unpaidInvoices.length > 0 && (
                <div className="md:col-span-2 space-y-2">
                  <div className="flex items-center gap-2 mb-2">
                    <input
                      type="checkbox"
                      id="linkInvoice"
                      checked={linkToInvoice}
                      onChange={e => {
                        setLinkToInvoice(e.target.checked);
                        if (!e.target.checked) setLinkedInvoiceId('');
                      }}
                      className="w-4 h-4 accent-[#004AC6] cursor-pointer"
                    />
                    <label htmlFor="linkInvoice"
                      className="text-[10px] font-semibold text-[#434655] uppercase tracking-wider cursor-pointer">
                      Link to Invoice
                    </label>
                  </div>

                  {linkToInvoice && (
                    <div>
                      <label htmlFor="addaccount-select-invoice" className="text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1 block">
                        Select Invoice
                      </label>
                      <SelectDropdown id="addaccount-select-invoice"
                        value={linkedInvoiceId}
                        onChange={e => setLinkedInvoiceId(e.target.value)}
                        placeholder="Select invoice..."
                        options={unpaidInvoices.map(inv => ({
                          value: inv.invoice_id,
                          label: `${inv.invoice_id} — ₹${formatWhole(inv.grand_total - (inv.total_paid || 0))} due${inv.status === 'overdue' ? ' ⚠ Overdue' : inv.status === 'partially_paid' ? ' (Partial)' : ' (Unpaid)'}`
                        }))}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Amount */}
              <div className="md:col-span-2 space-y-2">
                <label htmlFor="addaccount-amount" className="block text-[10px] font-semibold uppercase text-[#434655] tracking-wider ml-1">
                  Amount (₹) <span className="text-[#BA1A1A]">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[#434655] font-bold">₹</span>
                  <WholeNumberInput id="addaccount-amount"
                    name="amount"
                    value={formData.amount}
                    onChange={handleChange}
                    className={`w-full bg-[#F2F4F6] border-none rounded-lg pl-8 pr-4 py-4 text-2xl font-bold text-[#004AC6] focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all outline-none placeholder:text-[#C3C6D7] ${errors.amount ? 'ring-2 ring-[#BA1A1A]/30' : ''}`}
                    placeholder="0"
                  />
                </div>
                {errors.amount && <p className="text-xs text-[#BA1A1A] mt-1.5 ml-1">{errors.amount}</p>}
              </div>

              {/* Remark */}
              <div className="md:col-span-2 space-y-2">
                <label htmlFor="addaccount-remark" className="block text-[10px] font-semibold uppercase text-[#434655] tracking-wider ml-1">
                  Remark
                </label>
                <textarea id="addaccount-remark"
                  name="remark"
                  value={formData.remark}
                  onChange={handleChange}
                  className="w-full bg-[#F2F4F6] border-none rounded-lg px-4 py-3 text-sm font-medium focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all outline-none resize-none placeholder:text-[#C3C6D7]"
                  placeholder="Enter transaction details or reference numbers..."
                  rows={3}
                  autoComplete="off"
                />
              </div>
            </div>

            {/* Action Footer */}
            <div className="flex items-center justify-between pt-8 border-t border-[#ECEEF0]">
              {isEditing ? (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setShowDeleteModal(true)}
                  className="px-6 py-2.5 bg-[#DC2626] text-white font-bold rounded-xl text-sm hover:bg-red-700 transition-colors active:scale-95 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
                >
                  <Trash2 size={16} />
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              ) : (
                <div></div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="px-10 py-2.5 text-white font-bold rounded-xl text-sm shadow-lg shadow-[#004AC6]/20 hover:opacity-90 transition-all active:scale-95 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                style={{ background: 'linear-gradient(135deg, #004AC6 0%, #2563EB 100%)' }}
              >
                <Save size={16} />
                <span>{submitting ? (isEditing ? 'Updating...' : 'Saving...') : 'Save Entry'}</span>
              </button>
            </div>
          </form>
        </div>
      </main>

      {/* ─── Delete Confirmation — Stitch Glass Overlay ─── */}
      {showDeleteModal && (
        <div role="presentation"
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          style={{ backdropFilter: 'blur(8px)', backgroundColor: 'rgba(255,255,255,0.7)' }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="dialog-title-1" tabIndex={-1} className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-[#C3C6D7]/20 p-8 text-center outline-none">
            <div className="w-16 h-16 bg-red-100/50 rounded-full flex items-center justify-center mx-auto mb-6">
              <Trash2 size={28} className="text-[#DC2626]" />
            </div>
            <h3 id="dialog-title-1" className="text-lg font-bold text-[#0F172A] mb-2">Delete Entry?</h3>
            <p className="text-sm text-[#434655] mb-8 px-4">
              This action cannot be undone. This {entryLabel.toLowerCase()} entry will be permanently removed.
            </p>
            <div className="flex flex-col gap-3">
              <button
                onClick={() => handleDelete()}
                disabled={deleting}
                className="w-full py-3 bg-[#DC2626] text-white font-bold rounded-xl text-sm active:scale-95 transition-transform cursor-pointer hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Delete Entry
              </button>
              <button
                onClick={() => setShowDeleteModal(false)}
                className="w-full py-3 bg-[#ECEEF0] text-[#191C1E] font-bold rounded-xl text-sm hover:bg-[#E6E8EA] transition-colors active:scale-95 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      <NavigationWarningModal blocker={blocker} />
    </div>
  );
};

// An unknown entry type goes back one page. The check lives HERE so the form component below never returns before its hooks.
const AddAccountEntry = () => {
  const { type } = useParams();
  const navigate = useNavigate();
  const valid = type === 'maal' || type === 'jama';
  useEffect(() => { if (!valid) navigate(-1); }, [valid, navigate]);
  return valid ? <AddAccountEntryForm /> : null;
};

export default AddAccountEntry;

