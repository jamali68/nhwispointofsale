/**
 * ============================================================================
 * 🇵🇰 NH POS — FBR / PRA / SRB DIGITAL INVOICING & CONSULTANT PORTAL CONTROLLER
 * ============================================================================
 */
(function initFbrInvoicingPage() {
    'use strict';

    let currentAgency = null;
    let currentUserProfile = null;
    let currentCategoryId = localStorage.getItem('eb_active_business_category') || 'distributor';
    let scopedBills = [];

    function esc(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtRs(val) {
        return 'Rs. ' + Math.round(Number(val) || 0).toLocaleString('en-US');
    }

    function loadScopedBillsFromCache(agencyId, categoryId) {
        const list = [];
        const seen = new Set();

        function pushIfScoped(raw) {
            if (!raw || typeof raw !== 'object') return;
            if (raw.status === 'deleted' || raw.status === 'cancelled' || raw.isDeleted === true) return;
            if (raw.type === 'payment' || raw.isPaymentReceipt === true) return;
            if (agencyId && raw.agencyId && String(raw.agencyId) !== String(agencyId)) return;
            const recCat = String(raw.businessCategory || raw.categoryWorkspace || '').toLowerCase().trim();
            if (categoryId && recCat && recCat !== String(categoryId).toLowerCase().trim()) return;
            const key = String(raw.id || raw.billNo || Math.random());
            if (seen.has(key)) return;
            seen.add(key);
            const enriched = window.EBFbrTaxEngine
                ? window.EBFbrTaxEngine.enrichBillWithFbrRecord(raw, currentAgency)
                : raw;
            list.push(enriched);
        }

        // Read cached bills from localStorage keys used across NH POS
        const candidateKeys = ['eb_cached_bills', 'eb_bills_cache_v1', 'nh_cached_bills'];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && (k.startsWith('eb_bills_') || k.startsWith('eb_cached_bills') || candidateKeys.includes(k))) {
                try {
                    const parsed = JSON.parse(localStorage.getItem(k) || '[]');
                    const arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.data) ? parsed.data : []);
                    arr.forEach(pushIfScoped);
                } catch (_) {}
            }
        }

        // Also include any FBR submitted records stored locally for this agency & category
        if (window.EBFbrTaxEngine) {
            const submittedMap = window.EBFbrTaxEngine.getSubmittedInvoicesMap();
            Object.entries(submittedMap).forEach(([key, rec]) => {
                if (seen.has(key) || seen.has(String(rec.billNo))) return;
                if (agencyId && rec.agencyId && String(rec.agencyId) !== String(agencyId)) return;
                if (categoryId && rec.businessCategory && String(rec.businessCategory).toLowerCase() !== String(categoryId).toLowerCase()) return;
                pushIfScoped({
                    id: key,
                    billNo: rec.billNo || key,
                    date: rec.billDate || new Date().toISOString().slice(0, 10),
                    customerName: 'Registered Customer',
                    fbrIrn: rec.irn,
                    fbrStatus: rec.status,
                    fbrAuthority: rec.authority,
                    fbrQrString: rec.qrString,
                    fbrTaxableAmount: rec.totals && rec.totals.totalTaxable,
                    fbrSalesTax: rec.totals && rec.totals.totalSalesTax,
                    fbrFurtherTax: rec.totals && rec.totals.totalFurtherTax,
                    fbrAdvanceTax: rec.totals && rec.totals.totalAdvanceTax,
                    fbrNetPayable: rec.totals && rec.totals.totalNetPayable,
                    items: [{ name: 'Taxable Supply', qty: 1, rate: (rec.totals && rec.totals.totalTaxable) || 0 }]
                });
            });
        }

        list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        return list;
    }

    function renderHeroAndKpis() {
        if (!window.EBFbrTaxEngine) return;
        const cfg = window.EBFbrTaxEngine.getAgencyTaxConfig(currentAgency, currentCategoryId);
        const queue = window.EBFbrTaxEngine.getOfflineQueue();

        const authEl = document.getElementById('heroAuthorityBadge');
        const envEl = document.getElementById('heroEnvBadge');
        const catEl = document.getElementById('heroCategoryBadge');
        const qEl = document.getElementById('heroQueueBadge');

        if (authEl) authEl.textContent = `🏛️ Authority: ${cfg.authority} (${cfg.enabled ? 'ENABLED' : 'OPTIONAL'})`;
        if (envEl) envEl.textContent = cfg.environment === 'production' ? '🚀 Mode: PRODUCTION LIVE' : '🧪 Mode: SANDBOX TEST';
        if (catEl) catEl.textContent = `📂 Category: ${currentCategoryId.toUpperCase()}`;
        if (qEl) qEl.textContent = `⚡ Offline Queue: ${queue.length}`;

        let acceptedCount = 0;
        let pendingCount = queue.length;
        let outputTaxSum = 0;
        let furtherAdvSum = 0;

        scopedBills.forEach(b => {
            const prepared = window.EBFbrTaxEngine.validateAndPrepareFbrInvoice(b, currentAgency, {}, cfg);
            if (b.fbrIrn || b.fbrStatus === 'Accepted by FBR') {
                acceptedCount++;
            } else {
                pendingCount++;
            }
            outputTaxSum += Number(b.fbrSalesTax !== undefined ? b.fbrSalesTax : prepared.totals.totalSalesTax) || 0;
            furtherAdvSum += (Number(b.fbrFurtherTax !== undefined ? b.fbrFurtherTax : prepared.totals.totalFurtherTax) || 0) +
                             (Number(b.fbrAdvanceTax !== undefined ? b.fbrAdvanceTax : prepared.totals.totalAdvanceTax) || 0);
        });

        document.getElementById('kpiTotalBills').textContent = String(scopedBills.length);
        document.getElementById('kpiAcceptedBills').textContent = String(acceptedCount);
        document.getElementById('kpiPendingBills').textContent = String(pendingCount);
        document.getElementById('kpiOutputTax').textContent = fmtRs(outputTaxSum);
        document.getElementById('kpiFurtherAdvTax').textContent = fmtRs(furtherAdvSum);
    }

    function renderLiveInvoicesTable() {
        const tbody = document.getElementById('fbrInvoicesTableBody');
        if (!tbody || !window.EBFbrTaxEngine) return;
        const cfg = window.EBFbrTaxEngine.getAgencyTaxConfig(currentAgency, currentCategoryId);
        const filterVal = (document.getElementById('filterFbrStatus') || {}).value || 'all';

        const filtered = scopedBills.filter(b => {
            const st = b.fbrIrn ? (b.fbrStatus || 'Accepted by FBR') : 'Draft';
            if (filterVal === 'all') return true;
            if (filterVal === 'Queued') return st.includes('Queued');
            return st === filterVal;
        });

        if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#64748b;">No invoices in this filter for active category (<b>${esc(currentCategoryId)}</b>). Create a bill in POS or use Bulk CSV tab!</td></tr>`;
            return;
        }

        tbody.innerHTML = filtered.slice(0, 100).map((b, idx) => {
            const prepared = window.EBFbrTaxEngine.validateAndPrepareFbrInvoice(b, currentAgency, {}, cfg);
            const firstItem = prepared.items[0] || { hsCode: '1905.3100', uom: 'PCS', saleTypeScenario: 'standard_18' };
            const isAccepted = Boolean(b.fbrIrn || b.fbrStatus === 'Accepted by FBR');
            const statusText = b.fbrStatus || (isAccepted ? 'Accepted by FBR' : 'Draft');
            const badgeClass = isAccepted
                ? 'fbr-status-accepted'
                : (statusText.includes('Rejected') ? 'fbr-status-rejected' : 'fbr-status-draft');

            return `
            <tr>
                <td>
                    <b>#${esc(prepared.billNo)}</b>
                    <div style="font-size:11px; color:#64748b;">${esc(prepared.billDate)}</div>
                </td>
                <td>
                    <b>${esc(prepared.buyer.name)}</b>
                    <div style="font-size:11px; color:#64748b;">NTN/CNIC: ${esc(prepared.buyer.ntnOrCnic)} (${esc(prepared.buyer.status.toUpperCase())})</div>
                </td>
                <td>
                    <span style="font-family:monospace; font-weight:800; color:#0369a1;">HS: ${esc(firstItem.hsCode)}</span>
                    <div style="font-size:11px; color:#64748b;">UoM: ${esc(firstItem.uom)} • ${esc(firstItem.saleTypeScenario)}</div>
                </td>
                <td><b>${fmtRs(prepared.totals.totalTaxable)}</b></td>
                <td>
                    <b style="color:#0284c7;">${fmtRs(prepared.totals.totalTax)}</b>
                    <div style="font-size:10.5px; color:#64748b;">GST: ${fmtRs(prepared.totals.totalSalesTax)} | FT/236: ${fmtRs(prepared.totals.totalFurtherTax + prepared.totals.totalAdvanceTax)}</div>
                </td>
                <td>
                    ${b.fbrIrn
                        ? `<span style="font-family:monospace; font-size:11.5px; font-weight:800; color:#047857;">${esc(b.fbrIrn)}</span>`
                        : `<span style="font-size:11px; color:#94a3b8;">Not Posted Yet</span>`}
                </td>
                <td><span class="fbr-status-badge ${badgeClass}">${esc(statusText)}</span></td>
                <td style="text-align:right; white-space:nowrap;">
                    <button type="button" class="btn" onclick="window.__ebPostSingleBillToFbr(${idx})" style="background:${isAccepted ? '#0284c7' : '#059669'}; color:#fff; font-size:11px; font-weight:800; padding:5px 10px; border-radius:6px; border:none; cursor:pointer;">
                        <i class="fas ${isAccepted ? 'fa-qrcode' : 'fa-paper-plane'}"></i> ${isAccepted ? 'View QR / IRN' : 'Post to FBR'}
                    </button>
                </td>
            </tr>`;
        }).join('');
    }

    window.__ebPostSingleBillToFbr = async function(idx) {
        const bill = scopedBills[idx];
        if (!bill || !window.EBFbrTaxEngine) return;
        const cfg = window.EBFbrTaxEngine.getAgencyTaxConfig(currentAgency, currentCategoryId);
        const res = await window.EBFbrTaxEngine.submitFbrInvoiceWithProxy(bill, currentAgency, {}, cfg);

        if (!res.success) {
            Swal.fire({
                icon: 'error',
                title: 'FBR Validation Failed',
                html: `<div style="text-align:left; font-size:13px;">${(res.errors || []).map(e => `<div>❌ ${esc(e)}</div>`).join('')}</div>`
            });
            return;
        }

        bill.fbrIrn = res.irn;
        bill.fbrStatus = res.status;
        bill.fbrAuthority = res.authority;
        bill.fbrQrString = res.qrString;
        bill.fbrTaxableAmount = res.totals && res.totals.totalTaxable;
        bill.fbrSalesTax = res.totals && res.totals.totalSalesTax;
        bill.fbrFurtherTax = res.totals && res.totals.totalFurtherTax;
        bill.fbrAdvanceTax = res.totals && res.totals.totalAdvanceTax;
        bill.fbrNetPayable = res.totals && res.totals.totalNetPayable;

        renderHeroAndKpis();
        renderLiveInvoicesTable();
        renderAnnexCTable();

        const qrBlock = window.EBFbrTaxEngine.renderInvoiceFbrQrBlock(bill, currentAgency, { forceRender: true });
        Swal.fire({
            icon: 'success',
            title: `🇵🇰 ${res.authority} Digital Invoice Verified`,
            width: '600px',
            html: `
                <div style="text-align:left; font-size:12.5px;">
                    ${qrBlock}
                    ${res.autoFixesApplied && res.autoFixesApplied.length > 0 ? `<div style="margin-top:10px; padding:8px 10px; background:#f0fdf4; border:1px solid #86efac; border-radius:6px; color:#166534; font-size:11.5px;"><b>⚡ Auto-Fixes Applied:</b><br>${res.autoFixesApplied.map(a => `• ${esc(a)}`).join('<br>')}</div>` : ''}
                </div>
            `
        });
    };

    function renderCreditNotesTable() {
        const tbody = document.getElementById('fbrCreditNotesBody');
        if (!tbody || !window.EBFbrTaxEngine) return;
        const list = window.EBFbrTaxEngine.getCreditNotesList(currentAgency && currentAgency.id, currentCategoryId);
        if (list.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:20px; color:#64748b;">No FBR Credit Notes issued in this category yet. Click "+ Issue FBR Credit Note" or post a Sales Return from Delivery &amp; Returns.</td></tr>`;
            return;
        }
        tbody.innerHTML = list.map((cn, idx) => `
            <tr>
                <td><b>${esc(cn.voucherNo)}</b><div style="font-size:11px; color:#64748b;">${esc(cn.date)}</div></td>
                <td><b>${esc(cn.customerName)}</b></td>
                <td><span style="font-family:monospace; font-size:11px;">${esc(cn.refOriginalIrn || 'N/A')}</span></td>
                <td><span style="font-family:monospace; font-weight:800; color:#7c3aed;">${esc(cn.irn)}</span></td>
                <td><b>- ${fmtRs(cn.totals && cn.totals.totalTaxable)}</b></td>
                <td><b style="color:#dc2626;">- ${fmtRs(cn.totals && cn.totals.totalTax)}</b></td>
                <td>
                    <button type="button" class="btn" onclick="window.__ebShowCreditNoteQr(${idx})" style="background:#7c3aed; color:#fff; font-size:11px; font-weight:800; padding:4px 9px; border-radius:6px; border:none; cursor:pointer;">
                        <i class="fas fa-qrcode"></i> QR
                    </button>
                </td>
            </tr>
        `).join('');
    }

    window.__ebShowCreditNoteQr = function(idx) {
        if (!window.EBFbrTaxEngine) return;
        const list = window.EBFbrTaxEngine.getCreditNotesList(currentAgency && currentAgency.id, currentCategoryId);
        const cn = list[idx];
        if (!cn) return;
        const qrBlock = window.EBFbrTaxEngine.renderInvoiceFbrQrBlock({
            billNo: cn.voucherNo,
            date: cn.date,
            fbrIrn: cn.irn,
            fbrAuthority: cn.authority,
            fbrQrString: cn.qrString,
            fbrInvoiceType: 'CREDIT_NOTE',
            isCreditNote: true
        }, currentAgency, { forceRender: true });
        Swal.fire({
            title: `Credit Note ${esc(cn.voucherNo)}`,
            width: '580px',
            html: qrBlock
        });
    };

    function renderAnnexCTable() {
        const tbody = document.getElementById('annexCTableBody');
        if (!tbody || !window.EBFbrTaxEngine) return;
        const rows = window.EBFbrTaxEngine.generateAnnexCSalesTaxRows(scopedBills);
        if (rows.length === 0) {
            tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; padding:20px; color:#64748b;">Post invoices to FBR/PRA/SRB first to populate monthly Annex-C rows.</td></tr>`;
            return;
        }
        tbody.innerHTML = rows.map(r => `
            <tr>
                <td>${r.srNo}</td>
                <td style="font-family:monospace;">${esc(r.buyerNtnOrCnic)}</td>
                <td><b>${esc(r.buyerName)}</b><div style="font-size:10.5px; color:#64748b;">${esc(r.buyerType)}</div></td>
                <td>${esc(r.documentType)} #${esc(r.documentNo)}</td>
                <td>${esc(r.documentDate)}</td>
                <td style="font-family:monospace; font-size:11px; font-weight:800; color:#047857;">${esc(r.fbrIrn)}</td>
                <td style="font-family:monospace;">${esc(r.hsCode)}</td>
                <td><b>${fmtRs(r.taxableValue)}</b></td>
                <td style="color:#0284c7;"><b>${fmtRs(r.salesTax)}</b></td>
                <td>${fmtRs(r.furtherTax)}</td>
                <td>${fmtRs(r.advanceTax236)}</td>
            </tr>
        `).join('');
    }

    function exportAnnexCCsvFile() {
        if (!window.EBFbrTaxEngine) return;
        const rows = window.EBFbrTaxEngine.generateAnnexCSalesTaxRows(scopedBills);
        if (rows.length === 0) {
            Swal.fire('No FBR Invoices', 'Post at least 1 invoice to FBR/PRA/SRB before exporting Annex-C.', 'info');
            return;
        }
        const header = 'SrNo,BuyerNTN_CNIC,BuyerName,BuyerType,DocumentType,DocumentNo,Date,FBR_IRN,Authority,HSCode,Scenario,TaxableValue,SalesTax,FurtherTax,AdvanceTax236,TotalNetAmount';
        const csvLines = rows.map(r => [
            r.srNo,
            `"${String(r.buyerNtnOrCnic).replace(/"/g, '""')}"`,
            `"${String(r.buyerName).replace(/"/g, '""')}"`,
            `"${r.buyerType}"`,
            `"${r.documentType}"`,
            `"${r.documentNo}"`,
            r.documentDate,
            r.fbrIrn,
            r.authority,
            r.hsCode,
            r.saleTypeScenario,
            r.taxableValue,
            r.salesTax,
            r.furtherTax,
            r.advanceTax236,
            r.totalNetAmount
        ].join(','));

        const blob = new Blob([[header, ...csvLines].join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `FBR_Annex_C_${currentCategoryId}_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    function populateTaxProfileForm() {
        if (!window.EBFbrTaxEngine) return;
        const cfg = window.EBFbrTaxEngine.getAgencyTaxConfig(currentAgency, currentCategoryId);
        document.getElementById('cfgFbrEnabled').value = String(cfg.enabled === true);
        document.getElementById('cfgFbrAuthority').value = cfg.authority || 'FBR';
        document.getElementById('cfgFbrEnvironment').value = cfg.environment || 'sandbox';
        document.getElementById('cfgSellerNtn').value = cfg.sellerNtn || (currentAgency && currentAgency.ntn) || '';
        document.getElementById('cfgSellerStrn').value = cfg.sellerStrn || (currentAgency && currentAgency.strn) || '';
        document.getElementById('cfgPosId').value = cfg.posId || '810101';
        document.getElementById('cfgDefaultScenario').value = cfg.defaultScenario || 'standard_18';
        document.getElementById('cfgAdvanceTaxSection').value = cfg.advanceTaxSection || 'none';
        document.getElementById('cfgIncludeFurtherTax').value = String(cfg.includeFurtherTax === true);
        document.getElementById('cfgAutoPostOnBillSave').value = String(cfg.autoPostOnBillSave === true);
        document.getElementById('cfgShowQrOnPrints').value = String(cfg.showQrOnPrints !== false);
        document.getElementById('cfgMaxBackdateDays').value = String(cfg.maxBackdateDays !== undefined ? cfg.maxBackdateDays : 7);
    }

    function bindEvents() {
        // Tab switcher
        document.querySelectorAll('.fbr-tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.fbr-tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const target = btn.getAttribute('data-tab');
                document.querySelectorAll('.fbr-tab-pane').forEach(p => {
                    p.style.display = p.id === target ? 'block' : 'none';
                });
            });
        });

        const filterSel = document.getElementById('filterFbrStatus');
        if (filterSel) filterSel.addEventListener('change', renderLiveInvoicesTable);

        const batchBtn = document.getElementById('btnBatchPostAllDrafts');
        if (batchBtn) {
            batchBtn.addEventListener('click', async () => {
                const cfg = window.EBFbrTaxEngine.getAgencyTaxConfig(currentAgency, currentCategoryId);
                let posted = 0;
                for (const b of scopedBills) {
                    if (!b.fbrIrn) {
                        const res = await window.EBFbrTaxEngine.submitFbrInvoiceWithProxy(b, currentAgency, {}, cfg);
                        if (res && res.success) {
                            b.fbrIrn = res.irn;
                            b.fbrStatus = res.status;
                            b.fbrAuthority = res.authority;
                            b.fbrQrString = res.qrString;
                            posted++;
                        }
                    }
                }
                renderHeroAndKpis();
                renderLiveInvoicesTable();
                renderAnnexCTable();
                Swal.fire('Batch FBR Posting Complete', `${posted} invoice(s) validated & posted with official IRN & QR Codes.`, 'success');
            });
        }

        const sampleCsvBtn = document.getElementById('btnLoadSampleBulkCsv');
        if (sampleCsvBtn) {
            sampleCsvBtn.addEventListener('click', () => {
                const today = new Date().toISOString().slice(0, 10);
                const defHs = window.EBFbrTaxEngine.normalizeHsCode('', currentCategoryId);
                document.getElementById('bulkCsvTextarea').value = [
                    'billNo,date,customer,ntn,status,item,hsCode,uom,scenario,qty,rate,taxRate',
                    `INV-9001,${today},Al-Madina Traders,42101-1234567-1,filer,Standard Wholesale Lot,${defHs},CTN,standard_18,10,2500,18`,
                    `INV-9002,${today},Bismillah Mart,35202-7654321-3,non-filer,Retail Consumer Pack,${defHs},PCS,third_schedule_mrp,25,450,18`
                ].join('\n');
            });
        }

        const fileInput = document.getElementById('bulkCsvFileInput');
        if (fileInput) {
            fileInput.addEventListener('change', (e) => {
                const f = e.target.files && e.target.files[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = (ev) => {
                    document.getElementById('bulkCsvTextarea').value = String(ev.target.result || '');
                };
                reader.readAsText(f);
            });
        }

        const runBulkBtn = document.getElementById('btnRunBulkFbrSubmit');
        if (runBulkBtn) {
            runBulkBtn.addEventListener('click', async () => {
                const rawCsv = document.getElementById('bulkCsvTextarea').value.trim();
                const parsedBills = window.EBFbrTaxEngine.parseBulkCsvRowsToBills(rawCsv, currentCategoryId);
                if (parsedBills.length === 0) {
                    Swal.fire('Empty CSV', 'Please load the sample template or upload a valid CSV file.', 'warning');
                    return;
                }
                const cfg = window.EBFbrTaxEngine.getAgencyTaxConfig(currentAgency, currentCategoryId);
                let okCount = 0;
                for (const b of parsedBills) {
                    const res = await window.EBFbrTaxEngine.submitFbrInvoiceWithProxy(b, currentAgency, {}, cfg);
                    if (res.success) {
                        b.fbrIrn = res.irn;
                        b.fbrStatus = res.status;
                        b.fbrAuthority = res.authority;
                        b.fbrQrString = res.qrString;
                        scopedBills.unshift(b);
                        okCount++;
                    }
                }
                renderHeroAndKpis();
                renderLiveInvoicesTable();
                renderAnnexCTable();
                const resBox = document.getElementById('bulkUploadResultBox');
                if (resBox) {
                    resBox.style.display = 'block';
                    resBox.innerHTML = `<div style="padding:12px; background:#dcfce7; border:1px solid #86efac; border-radius:8px; color:#166534; font-weight:800;">✅ Batch Processed: ${okCount} of ${parsedBills.length} invoice(s) accepted by ${esc(cfg.authority)} with live IRN &amp; QR Codes!</div>`;
                }
            });
        }

        const cnBtn = document.getElementById('btnCreateQuickCreditNote');
        if (cnBtn) {
            cnBtn.addEventListener('click', async () => {
                const { value: formVal } = await Swal.fire({
                    title: '🔄 Issue FBR / PRA / SRB Credit Note',
                    html: `
                        <div style="text-align:left; font-size:12.5px;">
                            <label><b>Return Voucher / Credit Note #:</b></label>
                            <input id="swalCnNo" class="swal2-input" value="CN-${Math.floor(1000 + Math.random() * 9000)}" style="margin:4px 0 10px;">
                            <label><b>Original FBR Invoice IRN (Optional):</b></label>
                            <input id="swalOrigIrn" class="swal2-input" placeholder="e.g. FBR-810101-..." style="margin:4px 0 10px;">
                            <label><b>Customer / Buyer Name:</b></label>
                            <input id="swalCnCust" class="swal2-input" value="Registered Buyer" style="margin:4px 0 10px;">
                            <label><b>Returned Item Name &amp; Taxable Return Amount (Rs):</b></label>
                            <input id="swalCnAmt" type="number" class="swal2-input" value="5000" style="margin:4px 0 4px;">
                        </div>
                    `,
                    showCancelButton: true,
                    confirmButtonText: '✅ Generate FBR Credit Note & QR',
                    confirmButtonColor: '#7c3aed',
                    preConfirm: () => ({
                        voucherNo: document.getElementById('swalCnNo').value.trim(),
                        originalFbrIrn: document.getElementById('swalOrigIrn').value.trim(),
                        customerName: document.getElementById('swalCnCust').value.trim(),
                        amount: Number(document.getElementById('swalCnAmt').value) || 1000
                    })
                });
                if (!formVal) return;
                const cfg = window.EBFbrTaxEngine.getAgencyTaxConfig(currentAgency, currentCategoryId);
                const cnRes = window.EBFbrTaxEngine.createAndSaveCreditNote({
                    voucherNo: formVal.voucherNo,
                    originalFbrIrn: formVal.originalFbrIrn,
                    customerName: formVal.customerName,
                    businessCategory: currentCategoryId,
                    items: [{ name: 'Sales Return Credit Note Adjustment', qty: 1, rate: formVal.amount }]
                }, {}, currentAgency, cfg);
                renderCreditNotesTable();
                if (cnRes.success) {
                    Swal.fire('Credit Note Issued!', `Official Credit Note IRN: ${cnRes.irn}`, 'success');
                }
            });
        }

        const flushBtn = document.getElementById('btnFlushOfflineQueue');
        if (flushBtn) {
            flushBtn.addEventListener('click', async () => {
                const r = await window.EBFbrTaxEngine.flushOfflineFbrQueue();
                renderHeroAndKpis();
                renderLiveInvoicesTable();
                Swal.fire('Offline Queue Synced', `Flushed: ${r.flushed} | Remaining: ${r.remaining}`, 'success');
            });
        }

        const expBtn1 = document.getElementById('btnExportAnnexCQuick');
        const expBtn2 = document.getElementById('btnDownloadAnnexCCsv');
        if (expBtn1) expBtn1.addEventListener('click', exportAnnexCCsvFile);
        if (expBtn2) expBtn2.addEventListener('click', exportAnnexCCsvFile);

        const profileForm = document.getElementById('fbrTaxProfileForm');
        if (profileForm) {
            profileForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const agencyId = (currentAgency && currentAgency.id) || localStorage.getItem('eb_active_agencyId') || 'default';
                window.EBFbrTaxEngine.saveAgencyTaxConfig(agencyId, currentCategoryId, {
                    enabled: document.getElementById('cfgFbrEnabled').value === 'true',
                    authority: document.getElementById('cfgFbrAuthority').value,
                    environment: document.getElementById('cfgFbrEnvironment').value,
                    sellerNtn: document.getElementById('cfgSellerNtn').value.trim(),
                    sellerStrn: document.getElementById('cfgSellerStrn').value.trim(),
                    posId: document.getElementById('cfgPosId').value.trim() || '810101',
                    defaultScenario: document.getElementById('cfgDefaultScenario').value,
                    advanceTaxSection: document.getElementById('cfgAdvanceTaxSection').value,
                    includeFurtherTax: document.getElementById('cfgIncludeFurtherTax').value === 'true',
                    autoPostOnBillSave: document.getElementById('cfgAutoPostOnBillSave').value === 'true',
                    showQrOnPrints: document.getElementById('cfgShowQrOnPrints').value === 'true',
                    maxBackdateDays: Number(document.getElementById('cfgMaxBackdateDays').value) || 7
                });
                renderHeroAndKpis();
                renderLiveInvoicesTable();
                Swal.fire({
                    toast: true,
                    position: 'top-end',
                    timer: 2200,
                    showConfirmButton: false,
                    icon: 'success',
                    title: '✅ FBR / PRA / SRB Tax Profile Saved!'
                });
            });
        }
    }

    function initPage() {
        const monthInput = document.getElementById('consultantTaxMonth');
        if (monthInput) monthInput.value = new Date().toISOString().slice(0, 7);

        try {
            const cachedAg = localStorage.getItem('eb_cached_agency_profile');
            if (cachedAg) currentAgency = JSON.parse(cachedAg);
        } catch (_) {}

        const agId = (currentAgency && currentAgency.id) || localStorage.getItem('eb_active_agencyId') || '';
        if (currentAgency && window.BusinessCategories && typeof window.BusinessCategories.resolveActiveCategory === 'function') {
            currentCategoryId = window.BusinessCategories.resolveActiveCategory(currentAgency, currentCategoryId);
        }

        scopedBills = loadScopedBillsFromCache(agId, currentCategoryId);
        populateTaxProfileForm();
        renderHeroAndKpis();
        renderLiveInvoicesTable();
        renderCreditNotesTable();
        renderAnnexCTable();
        bindEvents();

        if (typeof firebase !== 'undefined' && firebase.auth) {
            firebase.auth().onAuthStateChanged(async (user) => {
                if (!user) return;
                try {
                    const db = firebase.firestore();
                    const uDoc = await db.collection('users').doc(user.uid).get({ source: 'cache' }).catch(() => db.collection('users').doc(user.uid).get());
                    if (uDoc && uDoc.exists) {
                        currentUserProfile = uDoc.data();
                        const userRole = currentUserProfile.role || 'owner';
                        const resolvedAgId = currentUserProfile.agencyId || agId;
                        if (resolvedAgId) {
                            const agDoc = await db.collection('agencies').doc(resolvedAgId).get({ source: 'cache' }).catch(() => db.collection('agencies').doc(resolvedAgId).get());
                            if (agDoc && agDoc.exists) {
                                currentAgency = { id: resolvedAgId, ...agDoc.data() };
                                if (window.BusinessCategories && typeof window.BusinessCategories.resolveActiveCategory === 'function') {
                                    currentCategoryId = window.BusinessCategories.resolveActiveCategory(currentAgency, currentCategoryId);
                                }
                            }
                        }
                        if (window.SaaSModules && typeof window.SaaSModules.enforcePagePaywall === 'function') {
                            const locked = window.SaaSModules.enforcePagePaywall('fbr_invoicing', '#fbrMainContainer', currentAgency, userRole, currentUserProfile);
                            if (locked) return;
                        }
                        scopedBills = loadScopedBillsFromCache(resolvedAgId, currentCategoryId);
                        populateTaxProfileForm();
                        renderHeroAndKpis();
                        renderLiveInvoicesTable();
                        renderCreditNotesTable();
                        renderAnnexCTable();
                    }
                } catch (_) {}
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initPage);
    } else {
        initPage();
    }
})();
