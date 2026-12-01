import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Printer, Plus, Trash2, Save, Edit, ArrowLeft } from 'lucide-react';
import { generateOrderPDF } from './generateOrderPDF';
import { useParams, useNavigate, useBlocker } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { sortProducts, generateProductCode, DEFAULT_PACKING_TYPE, ALLOWED_PACKING_TYPES } from '../../utils/productUtils';
import NavigationWarningModal from '../../components/NavigationWarningModal';
import PrinterSelectionModal from '../../components/PrinterSelectionModal';
import usePdfActions from '../../hooks/usePdfActions';
import RecordNotFound from '../../components/RecordNotFound';
import SearchableDropdown from '../../components/SearchableDropdown';
import SelectDropdown from '../../components/SelectDropdown';
import { getLocalDateString, formatDMY } from '../../utils/dateUtils';
import WholeNumberInput from '../../components/WholeNumberInput';
import RateInput from '../../components/RateInput';
import { formatWhole, formatRate } from '../../utils/formatMoney';
import { rateProblem } from '../../../shared/invoiceTotals';
import { normalizeQty } from '../../utils/quantity';
import FieldError, { inputClass } from '../../components/FieldError';
import DateInput from '../../components/DateInput';

// ─── Stitch-styled Add Item Form ───
const AddItemForm = ({ newItem, setNewItem, handleAddItem, products, formErrors, setFormErrors, productNameInputRef }) => {
  const dropError = (key) => setFormErrors((prev) => { if (!prev[key]) return prev; const { [key]: _gone, ...rest } = prev; return rest; });
  useEffect(() => { dropError('productName'); }, [newItem.productName]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { dropError('quantity'); }, [newItem.quantity]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { dropError('sellingPrice'); }, [newItem.sellingPrice]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showProdDropdown, setShowProdDropdown] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const prodWrapperRef = useRef(null);
  const sizeInputRef = useRef(null);
  const quantityInputRef = useRef(null);

  // Auto-scroll highlighted item into view
  useEffect(() => {
    if (highlightedIndex >= 0 && showProdDropdown) {
      const el = document.querySelector(`[data-co-prod-index="${highlightedIndex}"]`);
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex, showProdDropdown]);

  const filteredProducts = useMemo(() => {
    const filtered = products.filter(p =>
      (p.name || '').toLowerCase().includes(newItem.productName.toLowerCase())
    );
    return sortProducts(filtered, 'name', 'size');
  }, [products, newItem.productName]);



  const handleProductSelect = (product) => {
    setNewItem({
      ...newItem,
      code: product.code,
      productName: product.name,
      size: product.size || '',
      sellingPrice: (product.selling_price ?? product.sellingPrice ?? '').toString(),
      packingType: product.packing_type || product.packingType || DEFAULT_PACKING_TYPE,
    });
    setShowProdDropdown(false);
    setHighlightedIndex(-1);
  };

  const clearProductSearch = () => {
    setNewItem({ ...newItem, productName: '', code: '', size: '', sellingPrice: '' });
    setShowProdDropdown(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); clearProductSearch(); return; }
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      setShowProdDropdown(false);
      if (newItem.code) { quantityInputRef.current?.focus(); } else { sizeInputRef.current?.focus(); }
      return;
    }
    if (!showProdDropdown) return;
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); setHighlightedIndex(prev => Math.min(prev + 1, filteredProducts.length - 1)); break;
      case 'ArrowUp': e.preventDefault(); setHighlightedIndex(prev => Math.max(prev - 1, 0)); break;
      case 'Enter': e.preventDefault(); if (highlightedIndex >= 0 && filteredProducts[highlightedIndex]) { handleProductSelect(filteredProducts[highlightedIndex]); } break;
    }
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (prodWrapperRef.current && !prodWrapperRef.current.contains(event.target)) {
        setShowProdDropdown(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <section className="bg-white p-6 rounded-xl border border-[#2563EB]/20 shadow-[0_8px_30px_rgb(37,99,235,0.04)] print:hidden">
      <h3 className="text-xs font-semibold text-[#434655] uppercase tracking-wider mb-6">Quick Add Item</h3>
      <div className="grid grid-cols-1 lg:grid-cols-[3fr_1.5fr_1fr_1.2fr_1fr_2.5fr_2fr] gap-4 items-start">
        {/* Product Name */}
        <SearchableDropdown
          inputRef={productNameInputRef}
          wrapperRef={prodWrapperRef}
          id="co-product"
          label="Product Name"
          value={newItem.productName}
          placeholder="Start typing product..."
          error={formErrors.productName}
          isOpen={showProdDropdown}
          highlightedIndex={highlightedIndex}
          options={filteredProducts}
          onFocus={() => { setShowProdDropdown(true); setHighlightedIndex(0); }}
          onChange={(val) => { setNewItem({ ...newItem, productName: val }); setShowProdDropdown(true); setHighlightedIndex(0); }}
          onClear={clearProductSearch}
          onKeyDown={handleKeyDown}
          onSelect={handleProductSelect}
          onMouseEnter={(idx) => setHighlightedIndex(idx)}
          renderOption={(p) => (
            <>
              <div>
                <span className="font-semibold block text-[#191C1E]">{p.name}</span>
                {p.size && <span className="text-xs text-[#434655] mt-0.5">{p.size}</span>}
              </div>
              <span className="text-xs font-semibold text-[#434655]">
                ₹{formatRate(p.selling_price ?? p.sellingPrice ?? 0)}
              </span>
            </>
          )}
          emptyContent="No products found"
          aria-controls="co-product-options"
        />

        {/* Size */}
        <div>
          <label htmlFor="addcustome-size" className="block text-[10px] font-semibold text-[#434655] uppercase tracking-wider mb-1.5 ml-1">Size</label>
          <input id="addcustome-size" ref={sizeInputRef} type="text" value={newItem.size || ''} onChange={(e) => setNewItem({ ...newItem, size: e.target.value })} className="w-full bg-[#F2F4F6] border-none rounded-lg py-2.5 px-3 text-sm focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all outline-none" placeholder="e.g. 1Kg" />
          <div className="h-5"></div>
        </div>

        {/* Qty */}
        <div>
          <label htmlFor="co-qty" className="block text-[10px] font-semibold text-[#434655] uppercase tracking-wider mb-1.5 ml-1">Qty</label>
          <input
            id="co-qty" ref={quantityInputRef} type="number" min="0.001" step="0.001" value={newItem.quantity}
            onChange={(e) => setNewItem({ ...newItem, quantity: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddItem(); } }}
            className={inputClass(!!formErrors.quantity)} aria-invalid={formErrors.quantity ? true : undefined} aria-describedby={formErrors.quantity ? 'co-qty-error' : undefined}
            placeholder="0"
          />
          <div className="min-h-[1.25rem]">
            <FieldError id="co-qty-error">{formErrors.quantity}</FieldError>
          </div>
        </div>

        {/* Rate (Selling Price) */}
        <div>
          <label htmlFor="co-rate" className="block text-[10px] font-semibold text-[#434655] uppercase tracking-wider mb-1.5 ml-1">Rate</label>
          <RateInput
            id="co-rate"
            value={newItem.sellingPrice || ''}
            onChange={(e) => setNewItem({ ...newItem, sellingPrice: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddItem(); } }}
            className={inputClass(!!formErrors.sellingPrice)} aria-invalid={formErrors.sellingPrice ? true : undefined} aria-describedby={formErrors.sellingPrice ? 'co-rate-error' : undefined}
            placeholder="₹ 0"
          />
          <div className="min-h-[1.25rem]">
            <FieldError id="co-rate-error">{formErrors.sellingPrice}</FieldError>
          </div>
        </div>

        {/* Unit */}
        <div>
          <SelectDropdown
            label="Unit"
            value={newItem.packingType}
            onChange={(e) => setNewItem({ ...newItem, packingType: e.target.value })}
            options={ALLOWED_PACKING_TYPES}
          />
          <div className="h-5"></div>
        </div>

        {/* Item Remark */}
        <div>
          <label htmlFor="addcustome-item-remark" className="block text-[10px] font-semibold text-[#434655] uppercase tracking-wider mb-1.5 ml-1">Item Remark</label>
          <input id="addcustome-item-remark" type="text" value={newItem.itemRemark || ''} onChange={(e) => setNewItem({ ...newItem, itemRemark: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddItem(); } }} className="w-full bg-[#F2F4F6] border-none rounded-lg py-2.5 px-3 text-sm focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all outline-none" placeholder="Optional note..." />
          <div className="h-5"></div>
        </div>

        {/* Add Button */}
        <div>
          <span aria-hidden="true" className="block text-[10px] font-semibold text-[#434655] uppercase tracking-wider mb-1.5 ml-1 invisible">Add</span>
          <button onClick={handleAddItem} className="w-full text-white py-[11px] rounded-lg font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-all active:scale-95 shadow-md shadow-[#2563EB]/20 cursor-pointer" style={{ background: 'linear-gradient(135deg, #004AC6 0%, #2563EB 100%)' }}>
            <Plus size={16} />
            <span>Add Item</span>
          </button>
          <div className="h-5"></div>
        </div>
      </div>
    </section>
  );
};

// ─── Main Order Component ───
const AddCustomerOrder = () => {
  const wrapperRef = useRef(null);
  const printRef = useRef(null);
  const productNameInputRef = useRef(null);
  const { orderId: orderNo } = useParams();

  const [orderItems, setorderItems] = useState([]);
  const [newItem, setNewItem] = useState({ code: '', productName: '', size: '', quantity: '', sellingPrice: '', packingType: DEFAULT_PACKING_TYPE, itemRemark: '' });
  const [products, setProducts] = useState([]);
  const [buyer, setBuyer] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customers, setCustomers] = useState([]);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteAlsoPayment, setDeleteAlsoPayment] = useState(false);
  const deleteModalRef = useRef(null);

  // Focus the delete modal when it opens
  useEffect(() => {
    if (showDeleteModal) deleteModalRef.current?.focus();
  }, [showDeleteModal]);

  useEffect(() => {
    if (customerId && customers.length) {
      const cu = customers.find(c => c.customer_id === customerId);
      if (cu) { setBuyer(cu.name); setAddress(cu.address || ''); setMobileNo(cu.mobile || ''); }
    }
  }, [customers, customerId]);

  const [showCustDropdown, setShowCustDropdown] = useState(false);
  const [highlightedCustIndex, setHighlightedCustIndex] = useState(-1);
  const [mobileNo, setMobileNo] = useState('');
  const [address, setAddress] = useState('');
  const [remark, setRemark] = useState('');
  const [status, setStatus] = useState('Received');
  const [orderDate, setorderDate] = useState(getLocalDateString());
  const [customorderNo, setCustomorderNo] = useState('');
  const [formErrors, setFormErrors] = useState({});
  const [, setIsEditing] = useState(false);
  const [isSaved, setIsSaved] = useState(true);
  const [currentorderId, setCurrentorderId] = useState(orderNo || '');
  const [notFound, setNotFound] = useState(false);
  const [editIndex, setEditIndex] = useState(-1);

  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [paymentType, setPaymentType] = useState('Cash');
  const [paymentDate, setPaymentDate] = useState(getLocalDateString());
  const PAYMENT_TYPES = ['Cash', 'UPI', 'Bank', 'Cheque'];

  const [originalOrderData, setOriginalOrderData] = useState(null);
  const [isNewOrder, setIsNewOrder] = useState(true);
  const navigate = useNavigate();

  const isDirty = useMemo(() => {
    if (isNewOrder) return (customerId && orderItems.length > 0) || remark.trim() !== '' || parseFloat(paymentAmount || 0) > 0;
    if (!originalOrderData) return false;
    if (remark !== (originalOrderData.remark || '')) return true;
    if (orderDate !== originalOrderData.order_date) return true;
    if (status !== (originalOrderData.status || 'Received')) return true;
    if (parseFloat(paymentAmount || 0) !== parseFloat(originalOrderData.payment_amount || 0)) return true;
    if (paymentType !== (originalOrderData.payment_type || 'Cash')) return true;
    if (paymentDate !== (originalOrderData.payment_date || originalOrderData.order_date)) return true;
    if (orderItems.length !== originalOrderData.items.length) return true;
    for (let i = 0; i < orderItems.length; i++) {
      const curr = orderItems[i]; const orig = originalOrderData.items[i];
      if (!orig) return true;
      if (curr.code !== orig.product_code) return true;
      if (parseFloat(curr.quantity) !== parseFloat(orig.quantity)) return true;
      if ((curr.itemRemark || '') !== (orig.item_remark || '')) return true;
      if ((curr.packingType || '') !== (orig.packing_type || '')) return true;
    }
    return false;
  }, [isNewOrder, customerId, orderItems, originalOrderData, remark, orderDate, status, paymentAmount, paymentType, paymentDate]);

  const hasUnsavedChanges = useCallback(() => isDirty, [isDirty]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => hasUnsavedChanges() && currentLocation.pathname !== nextLocation.pathname);

  // Warn on page refresh / browser close
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isDirty) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);


  const formatQty = (val) => {
    const n = parseFloat(val) || 0;
    if (Number.isInteger(n)) return n.toString();
    return n.toFixed(3);
  };


  useEffect(() => { setCurrentorderId(orderNo || ''); }, [orderNo]);

  useEffect(() => {
    const getNextId = async () => {
      if (!orderNo) {
        try { const data = await window.api.invoke('cusOrders:getNextId'); setCustomorderNo(typeof data === 'object' ? data.next_id : data); } catch (err) { console.error('Error fetching next order id', err); }
      } else { setCustomorderNo(orderNo); }
    };
    getNextId();
    const fetchInitialData = async () => {
      try {
        const [customersData, productsData] = await Promise.all([window.api.getCustomers(), window.api.getProducts()]);
        setCustomers(customersData || []); setProducts(productsData || []);
      } catch (err) { console.error('Error fetching initial data:', err); }
    };
    fetchInitialData();
  }, [orderNo]);

  useEffect(() => {
    setNotFound(false);
    if (orderNo) {
      const fetchorder = async () => {
        try {
          const orderData = await window.api.invoke('cusOrders:get', orderNo);
          if (!orderData || orderData.error) { setNotFound(true); return; }
          if (orderData && !orderData.error) {
            const formatName = (name) => {
              if (!name) return '';
              return name.replace(/-/g, ' ').split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
            };
            const processedItems = orderData.items.map((item) => {
              const prod = !item.is_temporary ? (products.find((p) => p.code === item.product_code) || {}) : {};
              const baseName = item.product_name || item.resolved_name || prod.name || item.product_code;
              const nameWithSpaces = formatName(baseName);
              const quantity = normalizeQty(item.quantity);
              return { ...item, productName: nameWithSpaces, size: item.product_size || item.resolved_size || prod.size || '', code: item.product_code, quantity, sellingPrice: item.selling_price != null ? item.selling_price.toString() : '', packingType: item.packing_type || item.resolved_packing_type || prod.packing_type || DEFAULT_PACKING_TYPE, itemRemark: item.item_remark || '', isTemporary: item.is_temporary === 1 };
            });
            setorderItems(processedItems);
            setCurrentorderId(orderData.order_id || orderNo);
            setCustomerId(orderData.customer_id);
            const customer = customers.find(c => c.customer_id === orderData.customer_id);
            if (customer) { setBuyer(customer.name || orderData.customer_id); setMobileNo(customer.mobile || ''); setAddress(customer.address || ''); } else { setBuyer(orderData.customer_id); }
            setRemark(orderData.remark || '');
            setorderDate(orderData.order_date);
            setStatus(orderData.status || 'Received');
            if (orderData.payment_amount && orderData.payment_amount > 0) { setPaymentAmount(orderData.payment_amount.toString()); setPaymentType(orderData.payment_type || 'Cash'); setPaymentDate(orderData.payment_date || orderData.order_date); } else { setPaymentAmount(''); setPaymentType('Cash'); setPaymentDate(orderData.order_date); }
            setOriginalOrderData(orderData); setIsNewOrder(false);
          }
        } catch (err) { console.error('Error loading order:', err); }
      };
      fetchorder();
    }
  }, [orderNo, products]);

  useEffect(() => {
    const handleClickOutside = (event) => { if (wrapperRef.current && !wrapperRef.current.contains(event.target)) { setShowCustDropdown(false); setHighlightedCustIndex(-1); } };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auto-scroll highlighted customer into view
  useEffect(() => {
    if (highlightedCustIndex >= 0 && showCustDropdown) {
      const el = document.querySelector(`[data-co-cust-index="${highlightedCustIndex}"]`);
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedCustIndex, showCustDropdown]);

  useEffect(() => { if (customerId) { setIsEditing(true); setIsSaved(false); } }, [customerId]);

  useEffect(() => {
    const handleFormChange = () => { if (isSaved && customerId) { setIsEditing(true); setIsSaved(false); } };
    const formInputs = document.querySelectorAll('input, select, textarea');
    formInputs.forEach(input => { input.addEventListener('change', handleFormChange); });
    return () => { formInputs.forEach(input => { input.removeEventListener('change', handleFormChange); }); };
  }, [isSaved, customerId]);

  const validateForm = () => {
    const errors = {};
    if (!newItem.productName) errors.productName = 'Select or type a product';
    if (!newItem.quantity) {
      errors.quantity = 'Enter a quantity';
    } else if (parseFloat(newItem.quantity) <= 0) {
      errors.quantity = 'Must be above 0';
    }
    if (newItem.sellingPrice !== '' && newItem.sellingPrice != null) {
      const rate = Number(newItem.sellingPrice);
      if (!Number.isFinite(rate) || rate < 0) errors.sellingPrice = 'Enter a valid rate';
      else if (rateProblem(rate)) errors.sellingPrice = 'At most 2 decimals';
    }
    setFormErrors(errors);
    const firstBad = ['productName', 'quantity', 'sellingPrice'].find((k) => errors[k]);
    if (firstBad) document.getElementById({ productName: 'co-product', quantity: 'co-qty', sellingPrice: 'co-rate' }[firstBad])?.focus();
    return Object.keys(errors).length === 0;
  };

  const handleAddItem = () => {
    if (!validateForm()) return;
    const quantity = parseFloat(newItem.quantity);
    if (isNaN(quantity) || quantity <= 0) { toast.error('Please enter valid Quantity'); return; }
    const isAdHoc = !newItem.code;
    const productCode = isAdHoc ? generateProductCode(newItem.productName, newItem.size) : newItem.code;
    const neworderItem = { code: productCode || null, product_code: productCode || null, productName: newItem.productName, size: newItem.size || '', quantity: normalizeQty(quantity), sellingPrice: newItem.sellingPrice || '', packingType: newItem.packingType, itemRemark: newItem.itemRemark || '', isTemporary: isAdHoc };
    if (editIndex > -1) { const updated = [...orderItems]; updated[editIndex] = neworderItem; setorderItems(updated); setEditIndex(-1); toast.success('Item updated successfully'); } else { setorderItems([...orderItems, neworderItem]); toast.success('Item added successfully'); }
    setNewItem({ code: '', productName: '', size: '', quantity: '', sellingPrice: '', packingType: DEFAULT_PACKING_TYPE, itemRemark: '' });
    setFormErrors({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => { productNameInputRef.current?.focus(); }, 100);
  };

  const handleEditItem = (index) => {
    const item = orderItems[index];
    setNewItem({ code: item.code, productName: item.productName, size: item.size || '', quantity: item.quantity, sellingPrice: item.sellingPrice || '', packingType: item.packingType, itemRemark: item.itemRemark || '' });
    setEditIndex(index);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteItem = (indexToDelete) => {
    setorderItems(orderItems.filter((_, index) => index !== indexToDelete));
    setIsEditing(true); setIsSaved(false);
    toast.success('Item deleted successfully');
  };

  const handleSelectCustomer = (cust) => {
    setBuyer(cust.name); setCustomerId(cust.customer_id); setAddress(cust.address); setMobileNo(cust.mobile); setShowCustDropdown(false); setHighlightedCustIndex(-1);
  };

  const handleSaveNow = async () => {
    if (!customerId) { toast.error('Please select a valid customer'); return; }
    if (orderItems.length === 0) { toast.error('Add at least one item'); return; }
    const payAmt = parseFloat(paymentAmount || 0);
    const payProblem = (!Number.isFinite(payAmt) || payAmt < 0) ? 'Cannot be negative' : (!Number.isInteger(payAmt) ? 'Whole rupees only' : '');
    if (payProblem) { setPaymentError(payProblem); document.getElementById('co-payment')?.focus(); return; }
    const payload = {
      customer_id: customerId, order_date: orderDate, remark, status,
      items: orderItems.map(i => ({ product_code: i.code || i.product_code || null, product_name: i.productName || '', product_size: i.size || '', packing_type: i.packingType || '', quantity: parseFloat(i.quantity), selling_price: i.sellingPrice || null, item_remark: i.itemRemark || '', is_temporary: i.isTemporary ? 1 : 0 })),
      payment_amount: parseFloat(paymentAmount || 0), payment_type: paymentType, payment_date: paymentDate || orderDate
    };
    try {
      let data;
      if (currentorderId) { data = await window.api.invoke('cusOrders:update', { id: currentorderId, ...payload }); } else { data = await window.api.invoke('cusOrders:create', payload); }
      if (!data || data.error || data.success === false) { toast.error(data?.error || 'An error occurred while saving. Please try again.'); return; }
      toast.success(`Order saved successfully (ID: ${data.order_id || currentorderId})`);
      const savedOrderId = data.order_id || currentorderId;
      if (!currentorderId && data.order_id) { setCurrentorderId(data.order_id); setCustomorderNo(data.order_id); }
      setOriginalOrderData({ ...payload, order_id: savedOrderId, items: orderItems.map(i => ({ ...i, product_code: i.code || i.product_code, product_size: i.size || '', quantity: parseFloat(i.quantity), item_remark: i.itemRemark || '', packing_type: i.packingType || '' })) });
      setIsNewOrder(false); setIsSaved(true); setIsEditing(false);
    } catch (err) { console.error('Error saving order:', err); toast.error('An error occurred while saving. Please try again.'); }
  };

  const handleDelete = async () => {
    if (!currentorderId) { toast.error('No order to delete'); return; }
    try {
      const result = await window.api.invoke('cusOrders:delete', { order_id: currentorderId, deletePayment: deleteAlsoPayment });
      if (!result || result.error || result.success === false) { toast.error(result?.error || 'An error occurred while deleting. Please try again.'); return; }
      
      // Clear dirty state BEFORE navigating so useBlocker allows navigation
      setOriginalOrderData(null);
      setIsNewOrder(true);
      setorderItems([]);
      setRemark('');
      setPaymentAmount('');
      
      setShowDeleteModal(false);
      setDeleteAlsoPayment(false);
      toast.success(deleteAlsoPayment ? 'Order & payment entry deleted' : 'Order deleted (payment kept in ledger)');
      setTimeout(() => { navigate('/orders/customers'); }, 500);
    } catch (err) { console.error('Error deleting order:', err); toast.error('An error occurred while deleting. Please try again.'); }
  };

  // Double-submit guard: a second Ctrl+S / click while the first save is still running is ignored
  // (before, two quick presses created two documents).
  const savingRef = useRef(false);
  const handleSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    try { await handleSaveNow(); } finally { savingRef.current = false; }
  };

  // Ctrl+S save shortcut (ref-based to avoid stale closure)
  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (e.repeat) return;   // holding the keys down must not fire repeated saves
        if (showDeleteModal) return;
        handleSaveRef.current();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showDeleteModal]);

  // Global shortcut listeners (Ctrl+N → new, Ctrl+P → print)
  const handlePrintRef = useRef(null);
  useEffect(() => {
    const onNew = () => navigate('/orders/customers/add');
    const onPrint = () => {
      if (!isDirty && (currentorderId || !isNewOrder)) {
        handlePrintRef.current();
      }
    };
    window.addEventListener('shortcut:new', onNew);
    window.addEventListener('shortcut:print', onPrint);
    return () => {
      window.removeEventListener('shortcut:new', onNew);
      window.removeEventListener('shortcut:print', onPrint);
    };
  }, [isDirty, currentorderId, isNewOrder]);

  // Print / Save-as-PDF: one shared behaviour and set of messages for every printable page
  const pdf = usePdfActions();

  const showPrinterSelection = (generate) => pdf.openPdf(generate);

  const handlePrint = () => {
    try {
      showPrinterSelection((paper) => generateOrderPDF({
        orderType: 'Customer Order',
        orderId: customorderNo,
        orderDate,
        partyName: buyer,
        mobileNo,
        address,
        status,
        remark,
        orderItems,
        printMarathi: false,
        marathiNames: {},
        paper,
        // the advance payment is printed on the order too
        paymentAmount: parseFloat(paymentAmount || 0),
        paymentType,
        paymentDate,
      }));
    } catch (err) {
      console.error('PDF generation failed:', err);
      toast.error('Failed to generate PDF: ' + (err.message || 'Unknown error'));
    }
  };
  handlePrintRef.current = handlePrint;

  const getStatusColor = (s) => {
    const val = (s || '').toLowerCase();
    if (val === 'received') return 'bg-amber-50 text-amber-700 border-amber-200';
    if (val === 'in progress') return 'bg-blue-50 text-blue-700 border-blue-200';
    if (val === 'completed' || val === 'delivered') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (val === 'shipped') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    if (val === 'waiting for payment') return 'bg-orange-50 text-orange-700 border-orange-200';
    if (val === 'cancelled') return 'bg-rose-50 text-rose-700 border-rose-200';
    return 'bg-amber-50 text-amber-700 border-amber-200';
  };

  if (notFound) {
    return (
      <RecordNotFound
        recordType="Customer Order"
        recordId={orderNo}
        backPath="/orders/customers"
        backLabel="Back to Customer Orders"
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F9FB] print:bg-white print:p-0 print:text-black">
      {/* Navigation Warning Modal */}
      <NavigationWarningModal blocker={blocker} />

      {/* Printer Selection Modal */}
      <PrinterSelectionModal
        {...pdf.modalProps}
        title="Print Customer Order"
        subtitle={pdf.pending?.fileName || 'Customer Order'}
      />

      {/* ─── Top App Bar ─── */}
      <header className="bg-[#F7F9FB] flex justify-between items-center px-8 py-5 print:hidden">
        <div className="flex items-center gap-4">
          <button aria-label="Back to customer orders" onClick={() => navigate('/orders/customers', { state: { returnedFromOrder: customorderNo || orderNo } })} className="p-2 hover:bg-[#ECEEF0] rounded-full transition-colors cursor-pointer">
            <ArrowLeft size={20} className="text-[#191C1E]" />
          </button>
          <h2 className="text-xl font-bold text-[#191C1E]">{orderNo ? 'Edit Customer Order' : 'New Customer Order'}</h2>
          <span className={`text-xs font-bold px-3 py-1.5 rounded-full border ${getStatusColor(status)}`}>{status}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-[#434655] font-medium">{customorderNo || '...'}</span>
        </div>
      </header>

      {/* ─── Main Content ─── */}
      <main className="px-8 pb-12 max-w-7xl mx-auto space-y-6 print:p-0 print:m-0 print:space-y-2">
        {/* ─── Customer Details ─── */}
        <section className="bg-white p-8 rounded-xl shadow-sm border border-[#C3C6D7]/10 print:shadow-none print:border-none print:p-0 print:m-0" ref={printRef}>
          <div className="hidden print:block text-center mb-2">
            <h1 className="text-2xl font-bold">Customer Order</h1>
            <p className="text-xs text-gray-600">Order No: {customorderNo} | Date: {formatDMY(orderDate)}</p>
          </div>

          <h3 className="text-[0.65rem] font-semibold text-[#434655] uppercase tracking-[0.1em] mb-6 print:hidden">Customer Details</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-6 print:gap-y-2 print:gap-x-4">
            {/* Customer Name */}
            <SearchableDropdown
              wrapperRef={wrapperRef}
              label="Customer Name"
              value={buyer}
              placeholder="Search customer..."
              isOpen={showCustDropdown}
              highlightedIndex={highlightedCustIndex}
              options={customers.filter(c => c.name.toLowerCase().includes(buyer.toLowerCase()))}
              onFocus={() => { setShowCustDropdown(true); setHighlightedCustIndex(0); }}
              onChange={(val) => {
                setBuyer(val); setShowCustDropdown(true); setHighlightedCustIndex(0);
                const cust = customers.find(c => c.name.toLowerCase() === val.toLowerCase());
                if (cust) { setCustomerId(cust.customer_id); setAddress(cust.address); setMobileNo(cust.mobile); } else { setCustomerId(''); setAddress(''); setMobileNo(''); }
              }}
              onClear={() => { setBuyer(''); setCustomerId(''); setAddress(''); setMobileNo(''); setShowCustDropdown(false); }}
              onKeyDown={(e) => {
                if (!showCustDropdown) return;
                const filteredCusts = customers.filter(c => c.name.toLowerCase().includes(buyer.toLowerCase()));
                switch (e.key) {
                  case 'ArrowDown': e.preventDefault(); setHighlightedCustIndex(prev => Math.min(prev + 1, filteredCusts.length - 1)); break;
                  case 'ArrowUp': e.preventDefault(); setHighlightedCustIndex(prev => Math.max(prev - 1, 0)); break;
                  case 'Enter': e.preventDefault(); if (highlightedCustIndex >= 0 && filteredCusts[highlightedCustIndex]) { handleSelectCustomer(filteredCusts[highlightedCustIndex]); } break;
                  case 'Escape': e.preventDefault(); setShowCustDropdown(false); setHighlightedCustIndex(-1); break;
                }
              }}
              onSelect={handleSelectCustomer}
              onMouseEnter={(idx) => setHighlightedCustIndex(idx)}
              renderOption={(c) => (
                <>
                  <span className="font-semibold text-[#191C1E]">{c.name}</span>
                  {c.mobile && <span className="text-xs text-[#434655]">{c.mobile}</span>}
                </>
              )}
              emptyContent="No customers found"
              aria-controls="co-customer-options"
            />

            {/* Mobile */}
            <div className="flex flex-col space-y-2">
              <label htmlFor="addcustome-mobile-number" className="text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Mobile Number</label>
              <input id="addcustome-mobile-number" type="text" value={mobileNo} onChange={(e) => setMobileNo(e.target.value)} className="w-full bg-[#ECEEF0] border-none rounded-lg py-3 px-4 text-sm text-[#434655] font-medium outline-none focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all" placeholder="Mobile number" />
            </div>

            {/* Address */}
            <div className="flex flex-col space-y-2">
              <label htmlFor="addcustome-address" className="text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Address</label>
              <textarea id="addcustome-address" value={address} onChange={(e) => setAddress(e.target.value)} className="w-full bg-[#ECEEF0] border-none rounded-lg py-3 px-4 text-sm text-[#434655] font-medium outline-none focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all resize-none" placeholder="Address" rows="1" />
            </div>
          </div>
        </section>

        {/* ─── Order Details ─── */}
        <section className="bg-white p-8 rounded-xl shadow-sm border border-[#C3C6D7]/10 print:hidden">
          <h3 className="text-xs font-semibold text-[#434655] uppercase tracking-wider mb-6 print:hidden">Order Details</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-6 print:gap-y-2 print:gap-x-4">
            {/* Order Date */}
            <div className="flex flex-col space-y-2">
              <label htmlFor="addcustome-order-date" className="text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Order Date</label>
              <DateInput id="addcustome-order-date" value={orderDate} onChange={(e) => setorderDate(e.target.value)} className="w-full bg-[#F2F4F6] border-none rounded-lg py-2.5 px-3 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all" />
            </div>

            {/* Status */}
            <SelectDropdown
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              options={['Received', 'In Progress', 'Waiting for Payment', 'Completed', 'Shipped', 'Delivered', 'Cancelled']}
            />

            {/* Remark */}
            <div className="flex flex-col space-y-2">
              <label htmlFor="addcustome-order-remark" className="text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Order Remark</label>
              <input id="addcustome-order-remark" type="text" value={remark} onChange={(e) => setRemark(e.target.value)} className="w-full bg-white border border-[#C3C6D7]/20 rounded-lg py-3 px-4 text-sm font-medium outline-none focus:ring-2 focus:ring-[#2563EB]/20" placeholder="Add notes or instructions..." />
            </div>
          </div>
        </section>

        {/* ─── Quick Add Item ─── */}
        <AddItemForm newItem={newItem} setNewItem={setNewItem} handleAddItem={handleAddItem} products={products} formErrors={formErrors} setFormErrors={setFormErrors} productNameInputRef={productNameInputRef} />

        {/* ─── Items Table ─── */}
        <section className="bg-white rounded-xl overflow-hidden border border-[#C3C6D7]/10 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[0.65rem] font-semibold text-[#434655] uppercase tracking-widest border-b border-[#C3C6D7]/10">
                  <th className="px-8 py-5 w-16 print:px-2 print:py-1 print:text-[10px]">S.No</th>
                  <th className="px-8 py-5 print:px-2 print:py-1 print:text-[10px]">Item Name</th>
                  <th className="px-8 py-5 print:px-2 print:py-1 print:text-[10px]">Size</th>
                  <th className="px-8 py-5 text-right print:px-2 print:py-1 print:text-[10px]">Qty</th>
                  <th className="px-8 py-5 print:px-2 print:py-1 print:text-[10px]">Rate</th>
                  <th className="px-8 py-5 print:px-2 print:py-1 print:text-[10px]">Unit</th>
                  <th className="px-8 py-5 print:px-2 print:py-1 print:text-[10px]">Remark</th>
                  <th className="px-8 py-5 text-center print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C3C6D7]/5">
                {orderItems.map((item, index) => (
                  <tr key={index} className="hover:bg-[#F2F4F6]/50 transition-colors print:break-inside-avoid print:border-b print:border-gray-200">
                    <td className="px-8 py-5 text-sm text-[#434655] print:px-2 print:py-1 print:text-[10px]">{String(index + 1).padStart(2, '0')}</td>
                    <td className="px-8 py-5 text-sm font-bold text-[#191C1E] print:px-2 print:py-1 print:text-[10px]" style={{ maxWidth: '200px', wordWrap: 'break-word', whiteSpace: 'normal' }}>{item.productName}</td>
                    <td className="px-8 py-5 text-sm text-[#434655] print:px-2 print:py-1 print:text-[10px]">{item.size || '-'}</td>
                    <td className="px-8 py-5 text-sm font-medium text-[#191C1E] text-right print:px-2 print:py-1 print:text-[10px]">{formatQty(item.quantity)}</td>
                    <td className="px-8 py-5 text-sm font-medium text-[#191C1E] print:px-2 print:py-1 print:text-[10px]">{item.sellingPrice ? formatRate(item.sellingPrice) : '-'}</td>
                    <td className="px-8 py-5 text-sm text-[#434655] print:px-2 print:py-1 print:text-[10px]">{item.packingType}</td>
                    <td className="px-8 py-5 text-sm text-[#434655] print:px-2 print:py-1 print:text-[10px]" style={{ maxWidth: '150px', wordWrap: 'break-word', whiteSpace: 'normal' }}>{item.itemRemark || '-'}</td>
                    <td className="px-8 py-5 text-center print:hidden">
                      <div className="flex items-center justify-center gap-1">
                        <button aria-label={`Edit item ${item.productName}`} onClick={() => handleEditItem(index)} className="p-2 rounded-lg text-[#434655] hover:text-[#004AC6] hover:bg-white transition-all cursor-pointer"><Edit size={16} /></button>
                        <button aria-label={`Delete item ${item.productName}`} onClick={() => handleDeleteItem(index)} className="p-2 rounded-lg text-[#434655] hover:text-[#DC2626] hover:bg-red-50 transition-all cursor-pointer"><Trash2 size={16} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                {orderItems.length === 0 && (
                  <tr><td colSpan="8" className="px-8 py-12 text-center text-[#434655] text-sm">No items added yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* ─── Bottom: Payment + Actions ─── */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start print:hidden">
          <div className="bg-white p-8 rounded-xl shadow-sm border border-[#C3C6D7]/10 space-y-6">
            <h4 className="text-[0.65rem] font-semibold text-[#434655] uppercase tracking-[0.1em]">Payment / Advance Received</h4>
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium text-[#434655]">Date</span>
                <DateInput aria-label="Advance payment date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="w-40 text-right bg-[#F2F4F6] border-none rounded-lg py-2.5 px-3 text-sm font-medium outline-none focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all" />
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium text-[#434655]">Amount (₹)</span>
                <WholeNumberInput aria-label="Advance payment amount" id="co-payment" value={paymentAmount} onChange={(e) => { setPaymentAmount(e.target.value); setPaymentError(''); }} aria-invalid={paymentError ? true : undefined} aria-describedby={paymentError ? 'co-payment-error' : undefined} className={`w-32 text-right bg-[#F2F4F6] border-none rounded-lg py-2.5 px-3 text-sm font-medium outline-none focus:bg-white focus:ring-2 transition-all ${paymentError ? 'ring-2 ring-[#BA1A1A]/40 focus:ring-[#BA1A1A]/50' : 'focus:ring-[#004AC6]/15'}`} placeholder="0" />
              </div>
              {paymentError && <div className="flex justify-end -mt-2"><FieldError id="co-payment-error">{paymentError}</FieldError></div>}
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium text-[#434655]">Type</span>
                <SelectDropdown aria-label="Advance payment type"
                  value={paymentType}
                  onChange={(e) => setPaymentType(e.target.value)}
                  options={PAYMENT_TYPES}
                  selectClassName="w-32 text-center"
                />
              </div>
            </div>
          </div>

          {/* Action Buttons — matches Invoice pattern */}
          <div className="pt-8 border-t border-[#C3C6D7]/10 flex justify-between items-center mt-6">
            {/* Delete button (left side) — only for existing orders */}
            <div>
              {(currentorderId && !isNewOrder) && (
                <button
                  onClick={() => setShowDeleteModal(true)}
                  className="cursor-pointer px-6 py-3 bg-[#DC2626] text-white font-semibold text-xs uppercase rounded-xl shadow-lg shadow-[#DC2626]/20 hover:bg-red-700 active:scale-95 transition-all flex items-center gap-2"
                >
                  <Trash2 size={18} />
                  Delete Order
                </button>
              )}
            </div>
            {/* Save / Print button (right side) */}
            <div>
              {isDirty ? (
                <button
                  onClick={handleSave}
                  className="cursor-pointer px-12 py-3 bg-gradient-to-br from-[#004AC6] to-[#2563EB] text-white font-semibold text-xs uppercase rounded-xl shadow-lg shadow-[#004AC6]/20 hover:scale-[1.02] active:scale-95 transition-all flex items-center gap-2"
                >
                  <Save size={18} />
                  Save & Confirm
                </button>
              ) : (currentorderId || !isNewOrder) && (
                <button
                  onClick={handlePrint}
                  className="cursor-pointer px-8 py-3 bg-[#E6E8EA] text-[#191C1E] font-semibold text-xs uppercase rounded-xl hover:bg-[#E0E3E5] transition-all flex items-center gap-2"
                >
                  <Printer size={18} />
                  Print Order
                </button>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* ─── Delete Confirmation — Stitch Glass Overlay ─── */}
      {showDeleteModal && (
        <div role="presentation"
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 print:hidden outline-none"
          style={{ backdropFilter: 'blur(8px)', backgroundColor: 'rgba(255,255,255,0.7)' }}
          onKeyDown={(e) => { if (e.key === 'Escape') { setShowDeleteModal(false); setDeleteAlsoPayment(false); } }}
          onClick={(e) => { if (e.target === e.currentTarget) { setShowDeleteModal(false); setDeleteAlsoPayment(false); } }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="delete-order-heading" tabIndex={-1} ref={deleteModalRef} className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#C3C6D7]/20 p-8 outline-none">
            <div className="w-12 h-12 rounded-full bg-red-100/50 flex items-center justify-center text-red-600 mb-6 mx-auto"><Trash2 size={28} /></div>
            <h2 id="delete-order-heading" className="text-2xl font-bold text-[#0F172A] tracking-tight mb-3 text-center">Delete Order?</h2>
            <p className="text-[#434655] leading-relaxed mb-6 text-center">Are you sure you want to delete this order? This action cannot be undone.</p>
            {/* Show payment checkbox only when there's a linked payment */}
            {parseFloat(originalOrderData?.payment_amount || 0) > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6">
                <label htmlFor="delete-also-payment" className="flex items-start gap-3 cursor-pointer">
                  <input id="delete-also-payment"
                    type="checkbox"
                    checked={deleteAlsoPayment}
                    onChange={(e) => setDeleteAlsoPayment(e.target.checked)}
                    className="w-5 h-5 mt-0.5 rounded border-amber-300 text-red-600 focus:ring-red-500/20 cursor-pointer shrink-0"
                  />
                  <span className="block">
                    <span className="text-sm font-bold text-amber-800 block">Also delete ₹{formatWhole(originalOrderData.payment_amount)} payment from ledger (Jama)</span>
                    <span className="text-xs text-amber-600 mt-1 block">If unchecked, only the order will be deleted. The payment entry will remain in the customer's account.</span>
                  </span>
                </label>
              </div>
            )}
            <div className="flex items-center gap-3">
              <button onClick={() => { setShowDeleteModal(false); setDeleteAlsoPayment(false); }} className="flex-1 px-6 py-3 bg-[#E6E8EA] text-[#191C1E] font-bold rounded-xl hover:bg-[#E0E3E5] transition-all text-sm cursor-pointer">Cancel</button>
              <button onClick={async () => { await handleDelete(); }} className="flex-1 px-6 py-3 bg-[#DC2626] text-white font-bold rounded-xl shadow-lg shadow-[#DC2626]/20 hover:bg-red-700 active:scale-95 transition-all text-sm cursor-pointer">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AddCustomerOrder;