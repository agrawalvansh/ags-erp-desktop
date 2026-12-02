import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Printer, Plus, Trash2, Save, Edit, AlertTriangle, CircleX, Calculator, FileText } from 'lucide-react';
import { generateQuickSalePDF } from './generateQuickSalePDF';
import { useParams, useNavigate, useLocation, useBlocker } from 'react-router-dom';
import { Search } from 'lucide-react';
import FieldError, { inputClass } from '../../components/FieldError';
import { toast } from 'react-hot-toast';
import PageLoader from '../../components/PageLoader';
import RecordNotFound from '../../components/RecordNotFound';
import NavigationWarningModal from '../../components/NavigationWarningModal';
import { getLocalDateString, formatDMY } from '../../utils/dateUtils';
import PrinterSelectionModal from '../../components/PrinterSelectionModal';
import usePdfActions from '../../hooks/usePdfActions';
import CalculationSummary, { SummaryRow, GrandTotalRow } from '../../components/CalculationSummary';
import OutputPreferences from '../../components/OutputPreferences';
import {
    generateProductCode,
    capitalizeWords,
    ALLOWED_PACKING_TYPES,
    DEFAULT_PACKING_TYPE,
    sortProducts
} from '../../utils/productUtils';
import WeightCalculator from '../../utils/WeightCalculator';
import SelectDropdown from '../../components/SelectDropdown';
import RateInput from '../../components/RateInput';
import { formatExact, formatRate } from '../../utils/formatMoney';
// CHG-011: same money rule as the Invoice (shared with the backend)
import { calcInvoiceTotals, lineAmount, formatAmount, rateProblem } from '../../../shared/invoiceTotals';
import DateInput from '../../components/DateInput';

// Add Item Form Component (shared with Invoice)
const AddItemForm = ({ newItem, setNewItem, handleAddItem, products, formErrors, setFormErrors, productNameInputRef }) => {
  const dropError = (key) => setFormErrors((prev) => { if (!prev[key]) return prev; const { [key]: _gone, ...rest } = prev; return rest; });
  useEffect(() => { dropError('productName'); }, [newItem.productName]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { dropError('quantity'); }, [newItem.quantity]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { dropError('sellingPrice'); }, [newItem.sellingPrice]); // eslint-disable-line react-hooks/exhaustive-deps
    const [showProdDropdown, setShowProdDropdown] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(-1);
    const [showWeightCalc, setShowWeightCalc] = useState(false);
    const prodWrapperRef = useRef(null);
    const sizeInputRef = useRef(null);
    const quantityInputRef = useRef(null);

    // Auto-scroll highlighted item into view
    useEffect(() => {
        if (highlightedIndex >= 0 && showProdDropdown) {
            const el = document.querySelector(`[data-qs-prod-index="${highlightedIndex}"]`);
            el?.scrollIntoView({ block: 'nearest' });
        }
    }, [highlightedIndex, showProdDropdown]);

    const filteredProducts = useMemo(() => {
        const filtered = products.filter(p =>
            (p.name || '').toLowerCase().includes(newItem.productName.toLowerCase())
        );
        return sortProducts(filtered, 'name', 'size');
    }, [products, newItem.productName]);

    const clearProductSearch = () => {
        setNewItem({ ...newItem, productName: '', code: '', size: '', sellingPrice: '', originalProduct: null });
        setShowProdDropdown(false);
        setHighlightedIndex(-1);
        if (productNameInputRef?.current) productNameInputRef.current.focus();
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            clearProductSearch();
            return;
        }
        if (e.key === 'Tab' && !e.shiftKey) {
            // Tab from product name: go to Qty if DB product, Size if ad-hoc
            e.preventDefault();
            setShowProdDropdown(false);
            if (newItem.code) {
                quantityInputRef.current?.focus();
            } else {
                sizeInputRef.current?.focus();
            }
            return;
        }
        if (!showProdDropdown) return;
        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                setHighlightedIndex(prev => Math.min(prev + 1, filteredProducts.length - 1));
                break;
            case 'ArrowUp':
                e.preventDefault();
                setHighlightedIndex(prev => Math.max(prev - 1, 0));
                break;
            case 'Enter':
                e.preventDefault();
                if (highlightedIndex >= 0 && filteredProducts[highlightedIndex]) {
                    handleProductSelect(filteredProducts[highlightedIndex]);
                }
                break;
        }
    };

    const handleProductSelect = (product) => {
        setNewItem({
            ...newItem,
            code: product.code,
            productName: product.name,
            size: product.size || '',
            sellingPrice: (product.selling_price ?? product.sellingPrice ?? 0).toString(),
            packingType: product.packing_type || product.packingType || DEFAULT_PACKING_TYPE,
            originalProduct: product,
        });
        setShowProdDropdown(false);
        setHighlightedIndex(-1);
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
        <div className="bg-white p-6 rounded-xl border border-[#2563EB]/20 shadow-[0_8px_30px_rgb(37,99,235,0.04)] mb-8">
            <div className="flex items-center gap-2 mb-5">
                <Plus size={20} className="text-[#2563EB]" />
                <h2 className="text-sm font-bold text-[#191C1E] uppercase tracking-tight">Add New Item</h2>
            </div>

            <div className="grid grid-cols-12 gap-3 items-start">
                {/* Product Name — col-span-4 */}
                <div className="col-span-12 md:col-span-4 relative" ref={prodWrapperRef}>
                    <label htmlFor="qs-product" className="block text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Product Name</label>
                    <div className="relative">
                        <input
                            ref={productNameInputRef}
                            type="text"
                            value={newItem.productName}
                            onFocus={() => { setShowProdDropdown(true); setHighlightedIndex(0); }}
                            onChange={(e) => {
                                const capitalizedValue = capitalizeWords(e.target.value);
                                setNewItem({ ...newItem, productName: capitalizedValue, code: '' });
                                setShowProdDropdown(true);
                                setHighlightedIndex(0);
                            }}
                            onKeyDown={handleKeyDown}
                            className={inputClass(!!formErrors.productName, 'pr-10')} role="combobox" id="qs-product" aria-invalid={formErrors.productName ? true : undefined} aria-describedby={formErrors.productName ? 'qs-product-error' : undefined}
                            placeholder="Search product..."
                            aria-autocomplete="list"
                            aria-expanded={showProdDropdown}
                            aria-controls="qs-product-options"
                        />
                        {newItem.productName ? (
                            <button
                                type="button"
                                onClick={clearProductSearch}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#434655] hover:text-red-500 cursor-pointer transition-colors"
                                aria-label="Clear product search"
                                tabIndex={-1}
                            >
                                <CircleX size={16} />
                            </button>
                        ) : (
                            <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-[#434655]" size={16} />
                        )}
                        {showProdDropdown && (
                            <div className="absolute z-50 w-full mt-1 bg-white border border-[#C3C6D7]/30 rounded-lg shadow-lg max-h-60 overflow-y-auto" role="listbox" id="qs-product-options">
                                {filteredProducts.length > 0 ? (
                                    filteredProducts.map((p, index) => (
                                        <button
                                            key={p.code}
                                            data-qs-prod-index={index}
                                            role="option"
                                            aria-selected={highlightedIndex === index}
                                            className={`cursor-pointer w-full text-left px-4 py-3 transition-colors flex items-center justify-between text-sm ${highlightedIndex === index ? 'bg-[#EFF6FF]' : 'hover:bg-[#F2F4F6]'} ${index === 0 ? 'rounded-t-lg' : ''} ${index === filteredProducts.length - 1 ? 'rounded-b-lg' : ''}`}
                                            onClick={() => handleProductSelect(p)}
                                            onMouseEnter={() => setHighlightedIndex(index)}
                                        >
                                            <div>
                                                <span className="font-semibold block text-[#191C1E]">{p.name}</span>
                                                {p.size && <span className="text-xs text-[#434655] mt-0.5">{p.size}</span>}
                                            </div>
                                            <span className="text-xs font-semibold text-[#434655]">
                                                ₹{formatRate(p.selling_price ?? p.sellingPrice ?? 0)}
                                            </span>
                                        </button>
                                    ))
                                ) : (
                                    <div className="px-4 py-3 text-sm text-[#434655]/60 text-center italic">
                                        No products found — ad-hoc item
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                    <div className="min-h-[1.25rem]">
<FieldError id="qs-product-error">{formErrors.productName}</FieldError>
</div>
                </div>

                {/* Size — col-span-2 */}
                <div className="col-span-6 md:col-span-2">
                    <label htmlFor="createquic-size-variant" className="block text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Size / Variant</label>
                    <input id="createquic-size-variant"
                        ref={sizeInputRef}
                        type="text"
                        value={newItem.size || ''}
                        onChange={(e) => setNewItem({ ...newItem, size: e.target.value })}
                        className="w-full py-2.5 px-3 bg-[#F2F4F6] border-none rounded-lg text-sm focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all"
                        placeholder="e.g. 500g"
                    />
                    <div className="h-5"></div>
                </div>

                {/* Qty + Unit + Rate — col-span-4 */}
                <div className="col-span-12 md:col-span-4">
                    <div className="grid grid-cols-5 gap-2">
                        {/* Qty (40%) */}
                        <div className="col-span-2">
                            <label htmlFor="qs-qty" className="block text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Qty</label>
                            <div className="relative">
                                <input
                                    ref={quantityInputRef}
                                    type="number" min="0.001" step="0.001"
                                    value={newItem.quantity}
                                    onChange={(e) => setNewItem({ ...newItem, quantity: e.target.value })}
                                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddItem(); } }}
                                    className={inputClass(!!formErrors.quantity, 'pr-8')} id="qs-qty" aria-invalid={formErrors.quantity ? true : undefined} aria-describedby={formErrors.quantity ? 'qs-qty-error' : undefined}
                                    placeholder="0"
                                />
                                {/* Weight Calculator trigger */}
                                <button aria-label="Open the multi-weight calculator"
                                    type="button"
                                    onClick={() => setShowWeightCalc(true)}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-[#E6E8EA] text-[#434655] hover:text-[#004AC6] transition-colors cursor-pointer"
                                    title="Multi-weight calculator"
                                >
                                    <Calculator size={14} />
                                </button>
                                <WeightCalculator
                                    isOpen={showWeightCalc}
                                    onClose={() => setShowWeightCalc(false)}
                                    initialValue={newItem.quantity}
                                    onComplete={(total) => {
                                        setNewItem({ ...newItem, quantity: String(total) });
                                        setShowWeightCalc(false);
                                        setTimeout(() => quantityInputRef.current?.focus(), 50);
                                    }}
                                />
                            </div>
                        <div className="min-h-[1.25rem]">
<FieldError id="qs-qty-error">{formErrors.quantity}</FieldError>
</div>
</div>

                        {/* Unit (20%) */}
                        <div className="col-span-1">
                            <SelectDropdown
                              label="Unit"
                              value={newItem.packingType}
                              onChange={(e) => setNewItem({ ...newItem, packingType: e.target.value })}
                              options={ALLOWED_PACKING_TYPES}
                              selectClassName="text-[11px] font-bold text-center"
                            />
                        </div>

                        {/* Rate (40%) */}
                        <div className="col-span-2">
                            <label htmlFor="qs-rate" className="block text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Rate (₹)</label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#434655] text-xs font-bold">₹</span>
                                <RateInput
                                    value={newItem.sellingPrice}
                                    onChange={(e) => setNewItem({ ...newItem, sellingPrice: e.target.value })}
                                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddItem(); } }}
                                    className={inputClass(!!formErrors.sellingPrice, 'pl-7 pr-2')} id="qs-rate" aria-invalid={formErrors.sellingPrice ? true : undefined} aria-describedby={formErrors.sellingPrice ? 'qs-rate-error' : undefined}
                                    placeholder="0"
                                />
                                {!formErrors.sellingPrice && newItem.code && (newItem.originalProduct?.updated_at || newItem.originalProduct?.updatedAt) && (
                                    <p className="absolute left-1 top-full mt-1 text-[10px] text-[#64748B] font-semibold whitespace-nowrap">
                                        Updated: {formatDMY(newItem.originalProduct?.updated_at || newItem.originalProduct?.updatedAt) || '—'}
                                    </p>
                                )}
                            </div>
                        <div className="min-h-[1.25rem]">
<FieldError id="qs-rate-error">{formErrors.sellingPrice}</FieldError>
</div>
</div>
                    </div>
                </div>

                {/* Add Button — col-span-2 */}
                <div className="col-span-12 md:col-span-2 md:col-start-11">
                    <span className="block text-[10px] mb-1.5 invisible" aria-hidden="true">&nbsp;</span>
                    <button
                        onClick={handleAddItem}
                        className="cursor-pointer w-full py-2.5 bg-gradient-to-br from-[#004AC6] to-[#2563EB] text-white font-bold text-sm uppercase rounded-lg shadow-sm hover:opacity-90 transition-all flex items-center justify-center gap-2"
                    >
                        <Plus size={16} />
                        <span>Add Item</span>
                    </button>
                    <div className="h-5"></div>
                </div>
            </div>
        </div>
    );
};

// ============================================================
// Main Quick Sale Component
// ============================================================
const CreateQuickSale = () => {
    const printRef = useRef(null);
    const productNameInputRef = useRef(null);
    const { qsId } = useParams(); // set when editing an existing quick sale
    const navigate = useNavigate();
    const location = useLocation();

    // State
    const [invoiceItems, setInvoiceItems] = useState([]);
    const [newItem, setNewItem] = useState({
        code: '', productName: '', size: '', quantity: '',
        packingType: DEFAULT_PACKING_TYPE, sellingPrice: '', originalProduct: null,
    });
    const [total, setTotal] = useState(0);
    const [products, setProducts] = useState([]);
    const [saleDate, setSaleDate] = useState(getLocalDateString());
    const [customQsId, setCustomQsId] = useState('');
    const [formErrors, setFormErrors] = useState({});
    const [, setIsSaved] = useState(true);
    const [currentQsId, setCurrentQsId] = useState(qsId || '');
    const [notFound, setNotFound] = useState(false);
    const [editIndex, setEditIndex] = useState(-1);
    const [originalData, setOriginalData] = useState(null);
    const [isNewSale, setIsNewSale] = useState(true);
    const [remark, setRemark] = useState('');

    // Optional customer details (2.8.0) — stored with the quick sale, printed on the left of the PDF when filled
    const [customerName, setCustomerName] = useState('');
    const [customerMobile, setCustomerMobile] = useState('');
    const [customerAddress, setCustomerAddress] = useState('');

    // Time field state
    const [saleTime, setSaleTime] = useState(new Date().toTimeString().slice(0, 5));

    // Private note checkbox state
    const [isPrivateNote, setIsPrivateNote] = useState(false);

    // ForceNew modal state
    const [showForceNewModal, setShowForceNewModal] = useState(false);

    // Delete modal state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [isDeletePending, setIsDeletePending] = useState(false);
    const deleteModalRef = useRef(null);

    // "Convert to Invoice" confirm popup (2.8.0)
    const [showConvertModal, setShowConvertModal] = useState(false);
    const convertModalRef = useRef(null);

    // Dirty state detection
    const isDirty = useMemo(() => {
        // a populated customer field counts as unsaved work too (new sale), so the leave-page guard reacts to it
        if (isNewSale) return invoiceItems.length > 0 || !!(customerName.trim() || customerMobile.trim() || customerAddress.trim());
        if (!originalData) return false;
        if (saleDate !== originalData.qs_date) return true;
        if (remark !== (originalData.remark || '')) return true;
        if (customerName.trim() !== (originalData.customer_name || '').trim()) return true;
        if (customerMobile.trim() !== (originalData.customer_mobile || '').trim()) return true;
        if (customerAddress.trim() !== (originalData.customer_address || '').trim()) return true;
        if (saleTime !== (originalData.qs_time || '')) return true;
        if ((isPrivateNote ? 1 : 0) !== (originalData.is_private_note || 0)) return true;
        if (invoiceItems.length !== originalData.items.length) return true;
        for (let i = 0; i < invoiceItems.length; i++) {
            const curr = invoiceItems[i];
            const orig = originalData.items[i];
            if (!orig) return true;
            if (curr.code !== orig.product_code) return true;
            if (parseFloat(curr.quantity) !== parseFloat(orig.quantity)) return true;
            if (parseFloat(curr.sellingPrice) !== parseFloat(orig.selling_price)) return true;
        }
        return false;
    }, [isNewSale, invoiceItems, originalData, saleDate, remark, saleTime, isPrivateNote, customerName, customerMobile, customerAddress]);

    const hasUnsavedChanges = useCallback(() => isDirty, [isDirty]);

    const blocker = useBlocker(
        ({ currentLocation, nextLocation }) =>
            hasUnsavedChanges() && currentLocation.pathname !== nextLocation.pathname
    );

    // Reset state
    const resetState = useCallback(async () => {
        setInvoiceItems([]);
        setNewItem({ code: '', productName: '', size: '', quantity: '', packingType: DEFAULT_PACKING_TYPE, sellingPrice: '', originalProduct: null });
        setTotal(0);
        setSaleDate(getLocalDateString());
        setRemark('');
        setCustomerName(''); setCustomerMobile(''); setCustomerAddress('');
        setSaleTime(new Date().toTimeString().slice(0, 5));
        setIsPrivateNote(false);
        setFormErrors({});
        setIsSaved(true);
        setCurrentQsId('');
        setEditIndex(-1);
        setOriginalData(null);
        setIsNewSale(true);
        try {
            const data = await window.api.invoke('quickSales:getNextId');
            setCustomQsId(data.next_id);
        } catch (err) {
            console.error('Error fetching next QS id', err);
        }
    }, []);

    // whole numbers plain; otherwise 2-3 decimals (line amounts are exact to 3 decimals)
    const formatNumber = (value) => formatAmount(parseFloat(value) || 0);

    const formatQty = (val) => {
        const n = parseFloat(val) || 0;
        if (Number.isInteger(n)) return n.toString();
        return n.toFixed(3);
    };

    const formatIndian = (num) => {
        const n = Number(num);
        if (isNaN(n)) return '0';
        return n.toLocaleString('en-IN');
    };

    // Same function the backend uses to store quick_sales.total -> screen == PDF == database
    const calculateGrandTotal = () => {
        const { subtotal, roundOff, grandTotal } = calcInvoiceTotals({ items: invoiceItems });
        return { subtotal, roundOff, grandTotal };
    };

    // Reset when navigating to /quick-sales/create without a qsId
    useEffect(() => {
        if (!qsId && location.pathname === '/quick-sales/create') resetState();
    }, [qsId, location.pathname, resetState]);

    // Handle forceNew: when user clicks New Quick Sale in nav while already on QS page
    useEffect(() => {
        if (location.state?.forceNew) {
            window.history.replaceState({}, '');
            if (isDirty) {
                setShowForceNewModal(true);
            } else {
                resetState();
            }
        }
    }, [location.state?.forceNew, location.state?._ts]);

    useEffect(() => { setCurrentQsId(qsId || ''); }, [qsId]);

    // Fetch products + set ID when editing
    useEffect(() => {
        const init = async () => {
            try {
                const productsData = await window.api.getProducts();
                setProducts(productsData);
            } catch (err) { console.error('Error fetching products:', err); }

            // If editing existing quick sale, set the custom ID
            if (qsId) {
                setCustomQsId(qsId);
            }
            // Note: getNextId is handled by resetState() via the pathname effect
        };
        init();
    }, [qsId]);

    // Load existing quick sale for editing
    useEffect(() => {
        setNotFound(false);
        if (!qsId) return;
        const load = async () => {
            try {
                const qs = await window.api.invoke('quickSales:get', qsId);
                if (!qs || qs.error) { setNotFound(true); return; }

                const formatName = (name) => {
                    if (!name) return '';
                    return name.replace(/-/g, ' ').split(' ')
                        .map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
                };

                const processedItems = qs.items.map(item => {
                    const prod = products.find(p => p.code === item.product_code) || {};
                    // Use stored product_name for ad-hoc, resolved_name from JOIN, or fall back to product_code
                    const baseName = item.product_name || item.resolved_name || prod.name || item.product_code || '';
                    const productName = formatName(baseName);
                    return {
                        ...item,
                        productName,
                        code: item.product_code || null,
                        size: item.product_size || item.resolved_size || prod.size || '',
                        quantity: parseFloat(item.quantity).toFixed(3),
                        packingType: item.packing_type || item.resolved_packing_type || prod.packing_type || '',
                        sellingPrice: parseFloat(item.selling_price).toFixed(3),
                        amount: lineAmount(item.quantity, item.selling_price).toFixed(3),
                        isTemporary: item.is_temporary === 1,
                    };
                });

                setInvoiceItems(processedItems);
                setCurrentQsId(qs.qs_id);
                setSaleDate(qs.qs_date);
                setRemark(qs.remark || '');
                setCustomerName(qs.customer_name || '');
                setCustomerMobile(qs.customer_mobile || '');
                setCustomerAddress(qs.customer_address || '');
                setSaleTime(qs.qs_time || '');
                setIsPrivateNote(qs.is_private_note === 1);
                setOriginalData(qs);
                setIsNewSale(false);
                setIsSaved(true);
            } catch (err) { console.error('Error loading quick sale:', err); }
        };
        load();
    }, [qsId, products]);

    // Recalc total
    useEffect(() => {
        setTotal(calcInvoiceTotals({ items: invoiceItems }).subtotal);
    }, [invoiceItems]);

    const validateForm = () => {
        const errors = {};
        if (!newItem.productName) errors.productName = 'Select or type a product';
        if (!newItem.quantity) {
            errors.quantity = 'Enter a quantity';
        } else if (isNaN(parseFloat(newItem.quantity))) {
            errors.quantity = 'Enter a valid number';
        } else if (parseFloat(newItem.quantity) <= 0) {
            errors.quantity = 'Must be above 0';
        }
        if (!newItem.sellingPrice) {
            errors.sellingPrice = 'Enter a rate';
        } else if (isNaN(parseFloat(newItem.sellingPrice))) {
            errors.sellingPrice = 'Enter a valid number';
        } else if (parseFloat(newItem.sellingPrice) <= 0) {
            errors.sellingPrice = 'Must be above 0';
        } else if (rateProblem(newItem.sellingPrice)) {
            errors.sellingPrice = 'At most 2 decimals';
        }
        setFormErrors(errors);
        const firstBad = ['productName', 'quantity', 'sellingPrice'].find((k) => errors[k]);
        if (firstBad) document.getElementById({ productName: 'qs-product', quantity: 'qs-qty', sellingPrice: 'qs-rate' }[firstBad])?.focus();
        return Object.keys(errors).length === 0;
    };

    // Add / edit item — Quick Sale does NOT create/update products (ad-hoc items supported)
    const handleAddItem = async () => {
        if (!validateForm()) return;
        const quantity = parseFloat(newItem.quantity);
        const sellingPrice = parseFloat(newItem.sellingPrice);
        const amount = lineAmount(quantity, sellingPrice);

        // Determine if this is a known product or an ad-hoc item
        const isAdHoc = !newItem.code; // no product code means ad-hoc
        // Generate a product_code for ad-hoc items using the same pattern as Price List
        const productCode = isAdHoc
            ? generateProductCode(newItem.productName, newItem.size)
            : newItem.code;

        const newInvoiceItem = {
            code: productCode || null,
            product_code: productCode || null,
            productName: newItem.productName,
            size: newItem.size || '',
            quantity: quantity.toFixed(3),
            packingType: newItem.packingType,
            sellingPrice: sellingPrice.toFixed(3),
            amount: amount.toFixed(3),
            isTemporary: isAdHoc,
        };

        if (editIndex > -1) {
            const updated = [...invoiceItems]; updated[editIndex] = newInvoiceItem;
            setInvoiceItems(updated); setEditIndex(-1); toast.success('Item updated');
        } else {
            setInvoiceItems([...invoiceItems, newInvoiceItem]);
            toast.success(isAdHoc ? 'Ad-hoc item added' : 'Item added');
        }
        setNewItem({ code: '', productName: '', size: '', quantity: '', packingType: DEFAULT_PACKING_TYPE, sellingPrice: '', originalProduct: null });
        setFormErrors({});
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setTimeout(() => { if (productNameInputRef.current) productNameInputRef.current.focus(); }, 100);
    };

    const handleEditItem = (index) => {
        const item = invoiceItems[index];
        const originalProduct = item.code ? (products.find(p => p.code === item.code) || null) : null;
        setNewItem({
            code: item.code || '', productName: item.productName, size: item.size || '',
            quantity: item.quantity, packingType: item.packingType, sellingPrice: item.sellingPrice,
            originalProduct,
        });
        setEditIndex(index);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleDeleteItem = (indexToDelete) => {
        setInvoiceItems(invoiceItems.filter((_, i) => i !== indexToDelete));
        setIsSaved(false);
        toast.success('Item deleted');
    };

    // Save handler
    const handleSaveNow = async () => {
        if (invoiceItems.length === 0) { toast.error('Add at least one item'); return; }

        // Always stamp current time on save
        const currentTime = new Date().toTimeString().slice(0, 5);
        setSaleTime(currentTime);

        const payload = {
            qs_date: saleDate,
            remark,
            customer_name: customerName.trim(),
            customer_mobile: customerMobile.trim(),
            customer_address: customerAddress.trim(),
            qs_time: currentTime,
            is_private_note: isPrivateNote ? 1 : 0,
            items: invoiceItems.map(i => ({
                product_code: i.code || i.product_code || null,
                product_name: i.productName || '',
                product_size: i.size || '',
                packing_type: i.packingType || '',
                quantity: parseFloat(i.quantity),
                selling_price: parseFloat(i.sellingPrice),
                is_temporary: i.isTemporary ? 1 : 0
            })),
        };

        try {
            let data;
            if (currentQsId) {
                data = await window.api.invoke('quickSales:update', { qs_id: currentQsId, ...payload });
            } else {
                data = await window.api.invoke('quickSales:create', payload);
            }

            if (!data || data.error || data.success === false) {
                toast.error(data?.error || 'An error occurred while saving.');
                return;
            }

            const savedId = data.qs_id || currentQsId;
            toast.success(`Quick Sale saved (ID: ${savedId})`);

            if (!currentQsId && data.qs_id) {
                setCurrentQsId(data.qs_id);
                setCustomQsId(data.qs_id);
            }
            setOriginalData({
                ...payload, qs_id: savedId, qs_date: saleDate,
                qs_time: currentTime,
                is_private_note: isPrivateNote ? 1 : 0,
                items: invoiceItems.map(i => ({
                    product_code: i.code || i.product_code,
                    quantity: parseFloat(i.quantity),
                    selling_price: parseFloat(i.sellingPrice)
                }))
            });
            setIsNewSale(false);
            setIsSaved(true);
        } catch (err) {
            console.error('Error saving quick sale:', err);
            toast.error('An error occurred while saving.');
        }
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
                if (showForceNewModal || showDeleteModal || showConvertModal) return;
                handleSaveRef.current();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [showForceNewModal, showDeleteModal, showConvertModal]);

    // Global shortcut listeners (Ctrl+N → new, Ctrl+P → print)
    const handlePrintRef = useRef(null);
    useEffect(() => {
        const onNew = () => {
            if (isDirty) {
                setShowForceNewModal(true);
            } else {
                navigate('/quick-sales/create', { state: { forceNew: true, _ts: Date.now() } });
            }
        };
        const onPrint = () => {
            if (!isDirty && (currentQsId || !isNewSale)) {
                handlePrintRef.current();
            }
        };
        window.addEventListener('shortcut:new', onNew);
        window.addEventListener('shortcut:print', onPrint);
        return () => {
            window.removeEventListener('shortcut:new', onNew);
            window.removeEventListener('shortcut:print', onPrint);
        };
    }, [isDirty, currentQsId, isNewSale]);

    // Focus the delete modal when it opens
    useEffect(() => {
        if (showDeleteModal) deleteModalRef.current?.focus();
    }, [showDeleteModal]);
    useEffect(() => {
        if (showConvertModal) convertModalRef.current?.focus();
    }, [showConvertModal]);

    // Convert this SAVED, unchanged quick sale into an invoice: only the id travels; the Invoice page copies the lines (the customer is
    // not copied) and the backend deletes the quick sale when that invoice is saved. Leaving the invoice unsaved keeps the quick sale.
    const handleConvertToInvoice = () => {
        if (!currentQsId) return;
        setShowConvertModal(false);
        navigate('/invoice', { state: { fromQuickSale: { qsId: currentQsId } } });
    };

    // Delete entire quick sale
    const handleDeleteSale = async () => {
        if (!currentQsId) { toast.error('No quick sale to delete'); return; }
        setIsDeletePending(true);
        try {
            const result = await window.api.invoke('quickSales:delete', currentQsId);
            if (!result || result.error || result.success === false) {
                toast.error(result?.error || 'Failed to delete quick sale');
                return;
            }
            // Clear dirty state BEFORE resetting so blocker allows clear
            resetState();
            setShowDeleteModal(false);
            toast.success('Quick sale deleted permanently');
            // Navigate away so useParams doesn't reload the deleted ID
            setTimeout(() => { navigate('/quick-sales/create'); }, 500);
        } catch (err) {
            console.error('Error deleting quick sale:', err);
            toast.error('Failed to delete quick sale');
        } finally {
            setIsDeletePending(false);
        }
    };

    // Marathi print state
    const [printMarathi, setPrintMarathi] = useState(false);
    const [marathiNames, setMarathiNames] = useState({});
    const [isTranslating, setIsTranslating] = useState(false);

    // Print / Save-as-PDF: one shared behaviour and set of messages for every printable page
    const pdf = usePdfActions();

    const showPrinterSelection = (generate) => pdf.openPdf(generate);

    const handlePrint = async () => {
        const { roundOff: ro, grandTotal: gt } = calculateGrandTotal();
        const buildPDFData = (marathiNamesMap = {}) => ({
            qsId: customQsId,
            saleDate,
            invoiceItems,
            total,
            roundOff: ro,
            grandTotal: gt,
            remark,
            customerName,
            customerMobile,
            customerAddress,
            printMarathi,
            marathiNames: marathiNamesMap,
            isPrivateNote,
        });

        if (printMarathi) {
            setIsTranslating(true);
            try {
                const allNames = {}; // { productCode: marathiName }

                // ─── Part A: Handle DB products via existing translate system ───
                const allCodes = invoiceItems.map(i => i.code || i.product_code).filter(Boolean);
                if (allCodes.length > 0) {
                    // Translate any DB products missing Marathi names
                    const { missing } = await window.api.invoke('translate:checkMissing', allCodes);
                    for (const code of missing) {
                        const res = await window.api.invoke('translate:toMarathi', code);
                        if (!res.success) {
                            toast.error('Please connect to the internet to generate Marathi product names.');
                            setPrintMarathi(false);
                            setIsTranslating(false);
                            return;
                        }
                    }

                    // Fetch all available DB Marathi names
                    const { names } = await window.api.invoke('translate:getMarathiNames', allCodes);
                    Object.assign(allNames, names);
                }

                // ─── Part B: Fallback — translate any items still missing by name ───
                // Covers ad-hoc items, items not in DB, or items where DB transliteration failed
                for (const item of invoiceItems) {
                    const code = item.code || item.product_code;
                    if (!code || allNames[code]) continue; // already have name

                    const name = item.productName;
                    if (!name) continue;

                    const res = await window.api.invoke('translate:nameToMarathi', name);
                    if (!res.success) {
                        toast.error('Please connect to the internet to generate Marathi product names.');
                        setPrintMarathi(false);
                        setIsTranslating(false);
                        return;
                    }
                    allNames[code] = res.marathi_name;
                }

                // ─── All names ready — generate PDF ───
                setMarathiNames(allNames);
                setIsTranslating(false);
                showPrinterSelection((paper) => generateQuickSalePDF({ ...buildPDFData(allNames), paper }));
            } catch {
                toast.error('Please connect to the internet to generate Marathi product names.');
                setPrintMarathi(false);
                setIsTranslating(false);
            }
        } else {
            showPrinterSelection((paper) => generateQuickSalePDF({ ...buildPDFData(), paper }));
        }
    };
    handlePrintRef.current = handlePrint;

    const { roundOff, grandTotal } = calculateGrandTotal();

    if (notFound) {
        return (
            <RecordNotFound
                recordType="Quick Sale"
                recordId={qsId}
                backPath="/quick-sales/list"
                backLabel="Back to Quick Sales"
            />
        );
    }

    return (
        <div className="p-2 sm:p-6 min-h-screen bg-[#F7F9FB] print:bg-white print:p-0 print:text-black">
            {/* Navigation Warning Modal */}
            <NavigationWarningModal blocker={blocker} />

            {/* Force New Quick Sale Modal */}
            {showForceNewModal && (
                <div role="presentation" className="fixed inset-0 flex items-center justify-center z-[100] print:hidden" style={{ background: 'rgba(255, 255, 255, 0.7)', backdropFilter: 'blur(8px)' }}>
                    <div role="dialog" aria-modal="true" aria-labelledby="dialog-title-1" tabIndex={-1} className="bg-white rounded-xl shadow-2xl p-6 max-w-md mx-4 outline-none">
                        <div className="flex items-center justify-center mb-4">
                            <div className="w-12 h-12 bg-yellow-100 rounded-full flex items-center justify-center">
                                <AlertTriangle className="text-yellow-600" size={24} />
                            </div>
                        </div>
                        <h2 id="dialog-title-1" className="text-xl font-bold text-[#0F172A] text-center mb-2">Unsaved Changes</h2>
                        <p className="text-[#64748B] text-center mb-6">This quick sale has unsaved changes. Creating a new one will discard them.</p>
                        <div className="flex gap-3">
                            <button
                                onClick={() => setShowForceNewModal(false)}
                                className="flex-1 px-4 py-2.5 rounded-lg bg-[#2563EB] text-white font-medium hover:bg-[#1D4ED8] cursor-pointer"
                            >Keep Editing</button>
                            <button
                                onClick={() => { setShowForceNewModal(false); resetState(); }}
                                className="flex-1 px-4 py-2.5 rounded-lg border border-[#E2E8F0] text-[#64748B] font-medium hover:bg-[#F1F5F9] cursor-pointer"
                            >Discard & New</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Printer Selection Modal */}
            <PrinterSelectionModal
                {...pdf.modalProps}
                title="Print Quick Sale"
                subtitle={pdf.pending?.fileName || 'Quick Sale'}
            />

            {/* Full-Screen Marathi Translation Loader */}
            {isTranslating && (
                <PageLoader variant="overlay" message="Preparing Marathi print..." subtitle="Translating product names, please wait" />
            )}

            <div ref={printRef} className="max-w-[1040px] mx-auto bg-white shadow-sm rounded-xl border border-[#E2E8F0] overflow-hidden print:shadow-none print:rounded-none print:border-none print:w-[100%] print:m-0">
                {/* Top Bar — Reference / Title / Date / Time */}
                <div className="px-4 sm:px-6 py-4 border-b border-[#E2E8F0] bg-[#F8FAFC] print:bg-white print:py-3">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-[#64748B] uppercase tracking-wider">Reference</p>
                            <p className="text-sm font-bold text-[#2563EB]">{customQsId || '...'}</p>
                        </div>
                        <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-wide">QUICK SALE</h1>
                        <div className="flex items-center gap-4 text-right">
                            <div>
                                <p className="text-xs font-medium text-[#64748B] uppercase tracking-wider mb-1 text-left">Date</p>
                                <DateInput aria-label="Quick sale date" value={saleDate}
                                    onChange={(e) => setSaleDate(e.target.value)}
                                    className="w-40 text-sm font-semibold text-[#0F172A] border border-[#E2E8F0] rounded-md px-2 py-1 focus:ring-2 focus:ring-[#2563EB] focus:border-transparent print:border-none print:bg-transparent print:p-0"
                                />
                            </div>
                            <div>
                                <p className="text-xs font-medium text-[#64748B] uppercase tracking-wider mb-1 text-left">Time</p>
                                <input aria-label="Quick sale time"
                                    type="time" value={saleTime}
                                    onChange={(e) => setSaleTime(e.target.value)}
                                    className="w-32 text-sm font-semibold text-[#0F172A] border border-[#E2E8F0] rounded-md px-2 py-1 focus:ring-2 focus:ring-[#2563EB] focus:border-transparent print:border-none print:bg-transparent print:p-0"
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Customer details (optional) — name / mobile / address; printed on the left of the PDF when filled */}
                <section aria-label="Customer details (optional)" className="px-4 sm:px-6 py-3 border-b border-[#E2E8F0] print:py-2">
                    <div className="flex flex-wrap gap-4 items-end">
                        <div className="flex-1 min-w-[220px]">
                            <label htmlFor="qs-customer-name" className="block text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Customer Name <span className="normal-case font-normal">(optional)</span></label>
                            <input id="qs-customer-name" type="text" value={customerName} maxLength={100} autoComplete="off"
                                onChange={(e) => setCustomerName(e.target.value)} placeholder="Walk-in customer"
                                className="w-full text-sm font-semibold text-[#0F172A] border border-[#E2E8F0] rounded-md px-3 py-2 focus:ring-2 focus:ring-[#2563EB] focus:border-transparent"
                            />
                        </div>
                        <div className="w-44">
                            <label htmlFor="qs-mobile-number" className="block text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Mobile Number</label>
                            <input id="qs-mobile-number" type="text" inputMode="tel" value={customerMobile} maxLength={20} autoComplete="off"
                                onChange={(e) => setCustomerMobile(e.target.value)}
                                className="w-full text-sm font-semibold text-[#0F172A] border border-[#E2E8F0] rounded-md px-3 py-2 focus:ring-2 focus:ring-[#2563EB] focus:border-transparent"
                            />
                        </div>
                        <div className="flex-[2] min-w-[260px]">
                            <label htmlFor="qs-address" className="block text-[10px] font-semibold text-[#434655] uppercase mb-1.5 ml-1">Address</label>
                            <input id="qs-address" type="text" value={customerAddress} maxLength={300} autoComplete="off"
                                onChange={(e) => setCustomerAddress(e.target.value)}
                                className="w-full text-sm font-semibold text-[#0F172A] border border-[#E2E8F0] rounded-md px-3 py-2 focus:ring-2 focus:ring-[#2563EB] focus:border-transparent"
                            />
                        </div>
                    </div>
                </section>

                {/* Fast Entry Console (Add Item Form) */}
                <div className="p-4 sm:p-6 print:hidden">
                    <AddItemForm
                        newItem={newItem} setNewItem={setNewItem} handleAddItem={handleAddItem}
                        products={products} formErrors={formErrors} setFormErrors={setFormErrors} productNameInputRef={productNameInputRef}
                    />
                </div>

                {/* Items Table */}
                <section className="px-4 sm:px-8 pb-6">
                    <div className="overflow-hidden rounded-xl border border-[#C3C6D7]/10 shadow-sm bg-white">
                        <table className="w-full min-w-[700px] text-left border-collapse">
                            <thead className="bg-[#F2F4F6] text-[10px] font-semibold uppercase text-[#434655] tracking-wider">
                                <tr>
                                    <th className="py-4 px-6 w-16 print:py-1 print:px-2 print:text-[10px]">S.No</th>
                                    <th className="py-4 px-6 print:py-1 print:px-2 print:text-[10px]">Item Name</th>
                                    <th className="py-4 px-6 w-32 text-center print:py-1 print:px-2 print:text-[10px]">Size</th>
                                    <th className="py-4 px-6 w-32 text-right print:py-1 print:px-2 print:text-[10px]">Qty</th>
                                    <th className="py-4 px-6 w-32 text-right print:py-1 print:px-2 print:text-[10px]">Rate (₹)</th>
                                    <th className="py-4 px-6 w-40 text-right print:py-1 print:px-2 print:text-[10px]">Amount (₹)</th>
                                    <th className="py-4 px-6 w-24 text-center print:hidden">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="text-sm divide-y divide-[#ECEEF0]">
                                {invoiceItems.map((item, index) => (
                                    <tr key={index} className="hover:bg-[#F2F4F6]/50 transition-colors print:break-inside-avoid print:border-b print:border-gray-200 print:text-[10px]">
                                        <td className="py-4 px-6 text-[#434655] font-medium print:py-1 print:px-2 text-xs">{String(index + 1).padStart(2, '0')}</td>
                                        <td className="py-4 px-6 font-bold text-[#191C1E] print:py-1 print:px-2 text-xs" style={{ maxWidth: '200px', wordWrap: 'break-word', whiteSpace: 'normal' }}>
                                            <span className="print:hidden">{item.productName}</span>
                                            <span className="hidden print:inline">
                                                {printMarathi && marathiNames[item.code || item.product_code]
                                                    ? marathiNames[item.code || item.product_code]
                                                    : item.productName}
                                            </span>
                                        </td>
                                        <td className="py-4 px-6 text-[#434655] text-center print:py-1 print:px-2 text-xs">{item.size || '-'}</td>
                                        <td className="py-4 px-6 text-right text-[#191C1E] print:py-1 print:px-2 text-xs">{formatQty(item.quantity)} {item.packingType}</td>
                                        <td className="py-4 px-6 text-right font-medium print:py-1 print:px-2 text-xs">{formatNumber(item.sellingPrice)}</td>
                                        <td className="py-4 px-6 text-right font-bold text-[#004AC6] print:py-1 print:px-2 text-xs">{formatNumber(item.amount)}</td>
                                        <td className="py-4 px-6 text-center print:hidden">
                                            <div className="flex items-center justify-center gap-2">
                                                <button aria-label={`Edit item ${item.productName}`} onClick={() => handleEditItem(index)} className="cursor-pointer p-1.5 rounded-md text-[#434655] hover:text-[#004AC6] hover:bg-white transition-colors"><Edit size={15} /></button>
                                                <button aria-label={`Delete item ${item.productName}`} onClick={() => handleDeleteItem(index)} className="cursor-pointer p-1.5 rounded-md text-[#434655] hover:text-[#BA1A1A] hover:bg-white transition-colors"><Trash2 size={15} /></button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {invoiceItems.length === 0 && (
                                    <tr>
                                        <td colSpan="7" className="px-6 py-8 text-center text-[#434655] text-sm">
                                            No items added yet. Use the form above to add items.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>

                    </div>
                </section>

                {/* Bottom Section: Remarks + Summary — 7/5 grid */}
                <div className="px-4 sm:px-8 pb-6">
                    <div className="grid grid-cols-12 gap-8">
                        {/* Left Column (col-span-7) — Remarks */}
                        <div className="col-span-12 md:col-span-7 space-y-6">
                            {/* Remarks / Notes */}
                            <div>
                                <div className="flex items-center justify-between mb-2 ml-1">
                                    <label htmlFor="qs-remarks" className="block text-xs font-semibold text-[#434655] uppercase">Remarks / Notes</label>
                                    <label className="flex items-center gap-2 cursor-pointer print:hidden">
                                        <input
                                            type="checkbox"
                                            checked={isPrivateNote}
                                            onChange={(e) => setIsPrivateNote(e.target.checked)}
                                            className="w-4 h-4 rounded border-[#C3C6D7] text-[#004AC6] focus:ring-[#004AC6]/20 cursor-pointer"
                                        />
                                        <span className="text-xs font-medium text-[#434655]">Private Note — hidden in PDF</span>
                                    </label>
                                </div>
                                <textarea id="qs-remarks"
                                    value={remark}
                                    onChange={(e) => setRemark(e.target.value)}
                                    className="w-full p-4 bg-white border-none rounded-xl text-sm shadow-sm focus:ring-2 focus:ring-[#004AC6]/10"
                                    placeholder="Add any special instructions or remarks here..."
                                    rows="3"
                                />
                            </div>
                        </div>

                        {/* Right Column (col-span-5) — Calculation Summary */}
                        <div className="col-span-12 md:col-span-5">
                            <CalculationSummary>
                                <SummaryRow label="Subtotal" strong>₹{formatExact(total)}</SummaryRow>
                                <SummaryRow label="Round Off" tone="muted">{roundOff > 0 ? '+' : roundOff < 0 ? '−' : ''}₹{formatExact(Math.abs(roundOff))}</SummaryRow>
                                <GrandTotalRow>₹{formatIndian(grandTotal)}</GrandTotalRow>
                            </CalculationSummary>
                        </div>
                    </div>
                </div>

                {/* Output Preferences + Action Buttons — aligned right under summary */}
                <div className="px-4 sm:px-8 pb-8 print:hidden">
                    <div className="grid grid-cols-12 gap-8">
                        <div className="col-span-7"></div>
                        <div className="col-span-12 md:col-span-5 space-y-4">
                            {/* Output Preferences */}
                            <OutputPreferences printMarathi={printMarathi} onPrintMarathi={setPrintMarathi} />
                        </div>
                    </div>

                    {/* Footer Action Buttons — mutually exclusive Save / Print + Delete */}
                    <div className="pt-8 border-t border-[#C3C6D7]/10 flex justify-between items-center mt-6">
                        {/* Delete button (left side) — only for existing quick sales */}
                        <div>
                            {(currentQsId && !isNewSale) && (
                                <button
                                    onClick={() => setShowDeleteModal(true)}
                                    className="cursor-pointer px-6 py-3 bg-[#DC2626] text-white font-semibold text-xs uppercase rounded-xl shadow-lg shadow-[#DC2626]/20 hover:bg-red-700 active:scale-95 transition-all flex items-center gap-2"
                                >
                                    <Trash2 size={18} />
                                    Delete Quick Sale
                                </button>
                            )}
                        </div>

                        {/* Save / Print buttons (right side) */}
                        <div className="flex gap-4">
                            {isDirty ? (
                                <button
                                    onClick={handleSave}
                                    className="cursor-pointer px-12 py-3 bg-gradient-to-br from-[#004AC6] to-[#2563EB] text-white font-semibold text-xs uppercase rounded-xl shadow-lg shadow-[#004AC6]/20 hover:scale-[1.02] active:scale-95 transition-all flex items-center gap-2"
                                >
                                    <Save size={18} />
                                    Save & Confirm
                                </button>
                            ) : (currentQsId || !isNewSale) && (
                                <>
                                    <button
                                        onClick={() => setShowConvertModal(true)}
                                        className="cursor-pointer px-8 py-3 bg-white border border-[#C3C6D7] text-[#004AC6] font-semibold text-xs uppercase rounded-xl hover:bg-[#F2F4F6] transition-all flex items-center gap-2"
                                    >
                                        <FileText size={18} />
                                        Convert to Invoice
                                    </button>
                                    <button
                                        onClick={handlePrint}
                                        disabled={isTranslating}
                                        className={`cursor-pointer px-8 py-3 bg-[#E6E8EA] text-[#191C1E] font-semibold text-xs uppercase rounded-xl hover:bg-[#E0E3E5] transition-all flex items-center gap-2 ${isTranslating ? 'opacity-50' : ''}`}
                                    >
                                        <Printer size={18} />
                                        {isTranslating ? 'Translating...' : 'Print Quick Sale'}
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* ─── Delete Quick Sale Confirmation Modal — Stitch Glass Overlay ─── */}
            {showDeleteModal && (
                <div role="presentation"
                    className="fixed inset-0 z-[100] flex items-center justify-center p-4 print:hidden outline-none"
                    style={{ backdropFilter: 'blur(8px)', backgroundColor: 'rgba(255,255,255,0.7)' }}
                    onKeyDown={(e) => { if (e.key === 'Escape' && !isDeletePending) setShowDeleteModal(false); }}
                    onClick={(e) => { if (e.target === e.currentTarget && !isDeletePending) setShowDeleteModal(false); }}
                >
                    <div role="dialog" aria-modal="true" aria-labelledby="delete-sale-heading" tabIndex={-1} ref={deleteModalRef} className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#C3C6D7]/20 p-8 outline-none">
                        <div className="w-12 h-12 rounded-full bg-red-100/50 flex items-center justify-center text-red-600 mb-6 mx-auto">
                            <AlertTriangle size={28} />
                        </div>
                        <h2 id="delete-sale-heading" className="text-2xl font-bold text-[#0F172A] tracking-tight mb-3 text-center">
                            Delete Quick Sale?
                        </h2>
                        <p className="text-[#434655] leading-relaxed mb-8 text-center">
                            Are you sure you want to permanently delete <span className="font-bold text-[#191C1E]">"{currentQsId}"</span>? This action cannot be undone.
                        </p>
                        <div className="flex items-center gap-3">
                            <button
                                onClick={() => setShowDeleteModal(false)}
                                disabled={isDeletePending}
                                className="flex-1 px-6 py-3 bg-[#E6E8EA] text-[#191C1E] font-bold rounded-xl hover:bg-[#E0E3E5] transition-all text-sm cursor-pointer disabled:opacity-50"
                            >Cancel</button>
                            <button
                                onClick={handleDeleteSale}
                                disabled={isDeletePending}
                                className="flex-1 px-6 py-3 bg-[#DC2626] text-white font-bold rounded-xl shadow-lg shadow-[#DC2626]/20 hover:bg-red-700 active:scale-95 transition-all text-sm cursor-pointer disabled:opacity-50"
                            >
                                {isDeletePending ? 'Deleting...' : 'Delete Quick Sale'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── Convert to Invoice confirmation (2.8.0) ─── */}
            {showConvertModal && (
                <div role="presentation"
                    className="fixed inset-0 z-[100] flex items-center justify-center p-4 print:hidden outline-none"
                    style={{ backdropFilter: 'blur(8px)', backgroundColor: 'rgba(255,255,255,0.7)' }}
                    onKeyDown={(e) => { if (e.key === 'Escape') setShowConvertModal(false); }}
                    onClick={(e) => { if (e.target === e.currentTarget) setShowConvertModal(false); }}
                >
                    <div role="dialog" aria-modal="true" aria-labelledby="convert-sale-heading" tabIndex={-1} ref={convertModalRef} className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#C3C6D7]/30 p-8 outline-none">
                        <div className="w-12 h-12 rounded-full bg-blue-100/60 flex items-center justify-center text-[#004AC6] mb-6 mx-auto">
                            <FileText size={28} />
                        </div>
                        <h2 id="convert-sale-heading" className="text-2xl font-bold text-[#0F172A] tracking-tight mb-3 text-center">
                            Convert to Invoice?
                        </h2>
                        <p className="text-[#434655] leading-relaxed mb-3 text-center">
                            The {invoiceItems.length} item{invoiceItems.length === 1 ? '' : 's'} of <span className="font-bold text-[#191C1E]">{currentQsId}</span> are copied to a new invoice (estimate).
                        </p>
                        <p className="text-[#434655] leading-relaxed mb-3 text-center">
                            The customer name, mobile and address are <span className="font-bold text-[#191C1E]">not</span> copied — on the invoice you choose an existing customer or add a new one.
                        </p>
                        <p className="text-[#434655] leading-relaxed mb-8 text-center">
                            <span className="font-bold text-[#191C1E]">{currentQsId}</span> is deleted automatically when the invoice is saved. If you leave the invoice without saving, it stays.
                        </p>
                        <div className="flex items-center gap-3">
                            <button
                                onClick={() => setShowConvertModal(false)}
                                className="flex-1 px-6 py-3 bg-[#E6E8EA] text-[#191C1E] font-bold rounded-xl hover:bg-[#E0E3E5] transition-all text-sm cursor-pointer"
                            >Cancel</button>
                            <button
                                onClick={handleConvertToInvoice}
                                className="flex-1 px-6 py-3 text-white font-bold rounded-xl shadow-lg shadow-[#004AC6]/20 active:scale-95 transition-all text-sm cursor-pointer"
                                style={{ background: 'linear-gradient(135deg, #004AC6 0%, #2563EB 100%)' }}
                            >Convert</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CreateQuickSale;