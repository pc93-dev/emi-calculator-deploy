function formatCurrency(v){return '₹ '+Number(v).toLocaleString(undefined,{maximumFractionDigits:2})}

function calculateEMI(P, annualRate, nMonths){
  const r = annualRate/12/100;
  if (r === 0) {
    const emi = P / nMonths;
    return {emi, totalPayment: emi*nMonths, totalInterest: emi*nMonths - P};
  }
  const x = Math.pow(1+r, nMonths);
  const emi = P * r * x / (x - 1);
  const totalPayment = emi * nMonths;
  const totalInterest = totalPayment - P;
  return {emi, totalPayment, totalInterest};
}

function buildAmortization(P, annualRate, nMonths, emi){
  const r = annualRate/12/100;
  let balance = P;
  const rows = [];
  for(let m=1;m<=nMonths;m++){
    const interest = balance * r;
    const principal = Math.min(emi - interest, balance);
    const payment = principal + interest;
    balance = Math.max(balance - principal, 0);
    rows.push({month:m,payment,principal,interest,balance});
  }
  return rows;
}

function renderResults({emi,totalPayment,totalInterest}){
  document.getElementById('emiResult').textContent = formatCurrency(emi);
  document.getElementById('totalPayment').textContent = formatCurrency(totalPayment);
  document.getElementById('totalInterest').textContent = formatCurrency(totalInterest);
}

let currentLoanType = 'home';

function setLoanType(type){
  const loanAmount = document.getElementById('loanAmount');
  const loanSlider = document.getElementById('loanSlider');
  const interestRate = document.getElementById('interestRate');
  const interestSlider = document.getElementById('interestSlider');
  const tenure = document.getElementById('tenure');
  const tenureSlider = document.getElementById('tenureSlider');

  const presets = {
    home: { amount:500000, sliderMax:10000000, step:10000, rate:7.5, tenure:20, tenureUnit:'years', tenureMax:40 },
    personal: { amount:200000, sliderMax:3000000, step:1000, rate:12.5, tenure:5, tenureUnit:'years', tenureMax:10 },
    car: { amount:800000, sliderMax:5000000, step:1000, rate:9.0, tenure:5, tenureUnit:'years', tenureMax:7 }
  };

  const p = presets[type] || presets.home;
  currentLoanType = type;

  // update inputs and sliders
  loanAmount.value = p.amount;
  loanSlider.max = p.sliderMax;
  loanSlider.step = p.step;
  loanSlider.value = p.amount;

  interestRate.value = p.rate;
  interestSlider.value = p.rate;

  tenure.value = p.tenure;
  tenureSlider.max = p.tenureMax;
  tenureSlider.value = p.tenure;
  document.getElementById('tenureUnit').value = p.tenureUnit;

  // mark active tab
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  const btn = document.querySelector('.tab-btn[data-loan="'+type+'"]');
  if(btn) btn.classList.add('active');
  // persist selection
  try{ localStorage.setItem('emiLoanType', type); }catch(e){}
  // highlight dropdown item in header if present
  document.querySelectorAll('.dropdown-item').forEach(it => {
    try{ it.classList.toggle('active', it.getAttribute('data-loan') === type); }catch(e){}
  });
}

function renderTable(rows, startDate){
  const tbody = document.querySelector('#amortTable tbody');
  tbody.innerHTML = '';
  rows.forEach(r => {
    const emiDate = new Date(startDate);
    emiDate.setMonth(emiDate.getMonth() + r.month);
    const dateStr = emiDate.toLocaleDateString('en-IN', {year:'numeric', month:'short', day:'numeric'});
    const tr = document.createElement('tr');
    tr.innerHTML = `<td style="text-align:left">${r.month}</td>
      <td>${dateStr}</td>
      <td>${formatCurrency(r.payment)}</td>
      <td>${formatCurrency(r.principal)}</td>
      <td>${formatCurrency(r.interest)}</td>
      <td>${formatCurrency(r.balance)}</td>`;
    tbody.appendChild(tr);
  });
}
let barChartInstance = null;

function renderBarChart(rows, startDate, nMonths){
  const ctx = document.getElementById('barChart').getContext('2d');
  // Use formatted date labels and numeric datasets to avoid adapter issues
  const labels = rows.map(r => {
    const emiDate = new Date(startDate);
    emiDate.setMonth(emiDate.getMonth() + r.month);
    return emiDate.toLocaleDateString('en-IN', {year:'numeric', month:'short', day:'numeric'});
  });
  const principalData = rows.map(r => Number(r.principal.toFixed(2)));
  const interestData = rows.map(r => Number(r.interest.toFixed(2)));

  if (barChartInstance) barChartInstance.destroy();

  // choose time unit dynamically based on tenure (nMonths)
  const unit = (function(m){
    if(!m) return 'month';
    if(m <= 3) return 'week';
    if(m <= 24) return 'month';
    if(m <= 60) return 'quarter';
    return 'year';
  })(nMonths);

  // plugin to draw EMI total above each stacked bar
  const barTotalPlugin = {
    id: 'barTotalLabel',
    afterDatasetsDraw: function(chart){
      const ctx = chart.ctx;
      ctx.save();
      const datasetCount = chart.data.datasets.length;
      const meta0 = chart.getDatasetMeta(0);
      for(let i = 0; i < meta0.data.length; i++){
        let total = 0;
        for(let d=0; d<datasetCount; d++){
          const ds = chart.data.datasets[d];
          total += Number(ds.data[i]) || 0;
        }
        const el = meta0.data[i];
        const x = el.x;
        // compute top y using last dataset meta
        const lastMeta = chart.getDatasetMeta(datasetCount-1).data[i];
        const y = lastMeta.y - 6;
        ctx.fillStyle = '#0b2141';
        ctx.font = '12px Inter, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(Number(total).toLocaleString(undefined,{maximumFractionDigits:2}), x, y);
      }
      ctx.restore();
    }
  };

  // determine whether the device is touch-capable and choose pan modifier accordingly
  const isTouchDevice = (('ontouchstart' in window) || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0));
  const panModifier = isTouchDevice ? null : 'shift';

  barChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [
        { label: 'Principal', data: principalData, backgroundColor: '#0b63ff' },
        { label: 'Interest', data: interestData, backgroundColor: '#ff6b6b' }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true },
        zoom: {
          zoom: {
            wheel: { enabled: true, speed: 0.1 },
            pinch: { enabled: true },
            mode: 'x'
          },
          pan: { enabled: true, mode: 'x', modifierKey: panModifier }
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              const label = context.dataset.label || '';
              const value = context.parsed.y;
              return label + ': ' + Number(value).toLocaleString(undefined,{maximumFractionDigits:2});
            },
            footer: function(tooltipItems) {
              const idx = tooltipItems[0].dataIndex;
              const p = principalData[idx] || 0;
              const i = interestData[idx] || 0;
              const total = p + i;
              return 'EMI total: ' + Number(total).toLocaleString(undefined,{maximumFractionDigits:2});
            }
          }
        }
      },
      scales: {
        x: { stacked: true, title: { display: true, text: 'Date' } },
        y: { stacked: true, title: { display: true, text: 'Amount (₹)' } }
      },
      interaction: { intersect: false, mode: 'index' }
    },
    plugins: []
  });
}

// Removed duplicate non-time bar chart; using time-based bar chart above

function downloadTableAsCSV(){
  const table = document.getElementById('amortTable');
  let csv = [];
  for(let row of table.rows){
    let csvRow = [];
    for(let cell of row.cells){
      csvRow.push('"'+cell.textContent.replace(/"/g,'""')+'"');
    }
    csv.push(csvRow.join(','));
  }
  const csvContent = csv.join('\n');
  const blob = new Blob([csvContent], {type:'text/csv'});
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'emi-amortization.csv';
  a.click();
  window.URL.revokeObjectURL(url);
}

function downloadTableAsPDF(){
  const {jsPDF} = window.jspdf;
  const doc = new jsPDF();
  const table = document.getElementById('amortTable');
  const rows = [];
  for(let row of table.rows){
    const rowData = [];
    for(let cell of row.cells){
      rowData.push(cell.textContent);
    }
    rows.push(rowData);
  }
  
  const loanAmount = document.getElementById('loanAmount').value;
  const interestRate = document.getElementById('interestRate').value;
  const tenure = document.getElementById('tenure').value;
  const tenureUnit = document.getElementById('tenureUnit').value;
  
  doc.setFontSize(16);
  doc.text('EMI Calculator - Amortization Schedule', 14, 15);
  doc.setFontSize(10);
  doc.text(`Loan Amount: ₹${Number(loanAmount).toLocaleString()}`, 14, 25);
  doc.text(`Interest Rate: ${interestRate}%`, 14, 32);
  doc.text(`Tenure: ${tenure} ${tenureUnit}`, 14, 39);
  
  doc.autoTable({
    head: [rows[0]],
    body: rows.slice(1),
    startY: 50,
    styles: {fontSize: 9},
    columnStyles: {0: {cellWidth: 15}, 1: {cellWidth: 25}, 2: {cellWidth: 20}, 3: {cellWidth: 20}, 4: {cellWidth: 20}, 5: {cellWidth: 25}}
  });
  
  doc.save('emi-amortization.pdf');
}

function copyToClipboard(text){
  return navigator.clipboard.writeText(text);
}

function shareLink(){
  const loanAmount = document.getElementById('loanAmount').value;
  const interestRate = document.getElementById('interestRate').value;
  const tenure = document.getElementById('tenure').value;
  const tenureUnit = document.getElementById('tenureUnit').value;
  const startDate = document.getElementById('startDate').value;
  
  const baseUrl = window.location.origin + window.location.pathname;
  const params = new URLSearchParams({
    loanAmount,
    interestRate,
    tenure,
    tenureUnit,
    startDate,
    loanType: currentLoanType
  });
  const shareUrl = baseUrl + '?' + params.toString();
  // show share modal with url instead of copying immediately
  showShareModal(shareUrl);
}

function showShareModal(url){
  const modal = document.getElementById('shareModal');
  const input = document.getElementById('shareUrlInput');
  if(!modal || !input) return;
  input.value = url;
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  // auto-select for easy copy
  setTimeout(()=>{ try{ input.select(); }catch(e){} }, 50);
}

function hideShareModal(){
  const modal = document.getElementById('shareModal');
  if(!modal) return;
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
}

function loadFromURL(){
  const params = new URLSearchParams(window.location.search);
  if(params.has('loanAmount')){
    document.getElementById('loanAmount').value = params.get('loanAmount');
    document.getElementById('loanSlider').value = params.get('loanAmount');
  }
  if(params.has('interestRate')){
    document.getElementById('interestRate').value = params.get('interestRate');
    document.getElementById('interestSlider').value = params.get('interestRate');
  }
  if(params.has('tenure')){
    document.getElementById('tenure').value = params.get('tenure');
    document.getElementById('tenureSlider').value = params.get('tenure');
  }
  if(params.has('tenureUnit')){
    document.getElementById('tenureUnit').value = params.get('tenureUnit');
  }
  if(params.has('startDate')){
    document.getElementById('startDate').value = params.get('startDate');
  }
  if(params.has('loanType')){
    const t = params.get('loanType');
    setLoanType(t);
  }
}

let summaryPieInstance = null;

function renderSummaryPie(totalInterest, totalPrincipal){
  const ctx = document.getElementById('summaryPieChart').getContext('2d');
  
  if (summaryPieInstance) summaryPieInstance.destroy();
  
  summaryPieInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Principal', 'Interest'],
      datasets: [{
        data: [totalPrincipal, totalInterest],
        backgroundColor: ['#0b63ff', '#ff6b6b'],
        borderColor: ['#fff', '#fff'],
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: { display: true, position: 'bottom' },
        tooltip: {
          callbacks: {
            label: function(context) {
              const value = context.parsed;
              const total = context.dataset.data.reduce((a,b) => a+b, 0);
              const percent = ((value / total) * 100).toFixed(1);
              return context.label + ': ₹' + Number(value).toLocaleString(undefined,{maximumFractionDigits:2}) + ' (' + percent + '%)';
            }
          }
        }
      }
    }
  });
}

function calculateAndRender(){
  const P = Number(document.getElementById('loanAmount').value) || 0;
  const annualRate = Number(document.getElementById('interestRate').value) || 0;
  let tenure = Number(document.getElementById('tenure').value) || 0;
  const unit = document.getElementById('tenureUnit').value;
  const nMonths = unit === 'years' ? Math.round(tenure*12) : Math.round(tenure);
  const startDateInput = document.getElementById('startDate').value;
  const startDate = startDateInput ? new Date(startDateInput) : new Date();

  if (P <= 0 || nMonths <= 0) return;

  const {emi,totalPayment,totalInterest} = calculateEMI(P, annualRate, nMonths);
  renderResults({emi,totalPayment,totalInterest});
  const rows = buildAmortization(P, annualRate, nMonths, emi);
  renderTable(rows, startDate);
  renderBarChart(rows, startDate, nMonths);
  renderSummaryPie(totalInterest, P);
}

function resetForm(){
  // reset to current loan type presets and today's date
  setLoanType(currentLoanType || 'home');
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('startDate').value = today;
  calculateAndRender();
}

window.addEventListener('DOMContentLoaded',()=>{
  const loanAmountInput = document.getElementById('loanAmount');
  const loanSlider = document.getElementById('loanSlider');
  const interestRateInput = document.getElementById('interestRate');
  const interestSlider = document.getElementById('interestSlider');
  const tenureInput = document.getElementById('tenure');
  const tenureSlider = document.getElementById('tenureSlider');
  // set footer year
  const yearEl = document.getElementById('year');
  if(yearEl) yearEl.textContent = new Date().getFullYear();
  
  // Sync loan amount
  loanAmountInput.addEventListener('input', (e) => {
    loanSlider.value = e.target.value;
    calculateAndRender();
  });
  loanSlider.addEventListener('input', (e) => {
    loanAmountInput.value = e.target.value;
    calculateAndRender();
  });
  
  // Sync interest rate
  interestRateInput.addEventListener('input', (e) => {
    interestSlider.value = e.target.value;
    calculateAndRender();
  });
  interestSlider.addEventListener('input', (e) => {
    interestRateInput.value = e.target.value;
    calculateAndRender();
  });
  
  // Sync tenure
  tenureInput.addEventListener('input', (e) => {
    tenureSlider.value = e.target.value;
    calculateAndRender();
  });
  tenureSlider.addEventListener('input', (e) => {
    tenureInput.value = e.target.value;
    calculateAndRender();
  });
  
  // Tenure unit change
  document.getElementById('tenureUnit').addEventListener('change', calculateAndRender);
  
  // Start date change
  document.getElementById('startDate').addEventListener('change', calculateAndRender);
  
  // Download and share buttons
  document.getElementById('downloadPdfBtn').addEventListener('click', downloadTableAsPDF);
  document.getElementById('downloadCsvBtn').addEventListener('click', downloadTableAsCSV);
  document.getElementById('shareBtn').addEventListener('click', shareLink);
  
  // Loan type tab buttons
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const t = btn.getAttribute('data-loan');
      setLoanType(t);
      calculateAndRender();
    });
  });

  // Header calculator dropdown toggle and handlers
  const calcToggle = document.getElementById('nav-calculator');
  const calcDropdown = document.getElementById('calculatorDropdown');
  if(calcToggle && calcDropdown){
    calcToggle.addEventListener('click', (e) => {
      e.preventDefault();
      const isShown = calcDropdown.classList.toggle('show');
      calcDropdown.setAttribute('aria-hidden', (!isShown).toString());
    });

    calcDropdown.querySelectorAll('.dropdown-item').forEach(item => {
      item.addEventListener('click', (ev) => {
        const t = item.getAttribute('data-loan');
        setLoanType(t);
        calculateAndRender();
        calcDropdown.classList.remove('show');
        calcDropdown.setAttribute('aria-hidden', 'true');
        // bring calculator section into view
        const calcSection = document.getElementById('calculator');
        if(calcSection) calcSection.scrollIntoView({behavior:'smooth'});
      });
    });

    // close dropdown when clicking outside
    document.addEventListener('click', (ev) => {
      if(!calcDropdown.contains(ev.target) && !calcToggle.contains(ev.target)){
        calcDropdown.classList.remove('show');
        calcDropdown.setAttribute('aria-hidden', 'true');
      }
    });
  }

  // Mobile hamburger menu toggle
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const mainNav = document.querySelector('.main-nav');
  if(hamburgerBtn && mainNav){
    hamburgerBtn.addEventListener('click', (e)=>{
      e.stopPropagation();
      const shown = mainNav.classList.toggle('show');
      // If showing a dropdown menu inside, ensure it's hidden
      if(!shown){
        // close internal dropdown if open
        if(calcDropdown) { calcDropdown.classList.remove('show'); calcDropdown.setAttribute('aria-hidden','true'); }
      }
    });

    // close nav when clicking any link inside (use event delegation)
    mainNav.addEventListener('click', (ev)=>{
      const target = ev.target;
      if(target.matches('a') || target.matches('.dropdown-item')){
        mainNav.classList.remove('show');
      }
    });

    // close nav when clicking outside
    document.addEventListener('click', (ev)=>{
      if(!mainNav.contains(ev.target) && !hamburgerBtn.contains(ev.target)){
        mainNav.classList.remove('show');
      }
    });
    // close on resize to desktop
    window.addEventListener('resize', ()=>{ if(window.innerWidth > 700) mainNav.classList.remove('show'); });
  }

  // Share modal event wiring
  const copyShareBtn = document.getElementById('copyShareBtn');
  const shareModalClose = document.getElementById('shareModalClose');
  const shareModal = document.getElementById('shareModal');
  const shareModalOverlay = document.getElementById('shareModalOverlay');
  const shareUrlInput = document.getElementById('shareUrlInput');
  const openShareBtn = document.getElementById('openShareBtn');

  if(copyShareBtn && shareUrlInput){
    copyShareBtn.addEventListener('click', ()=>{
      const val = shareUrlInput.value;
      copyToClipboard(val).then(()=>{
        copyShareBtn.textContent = 'Copied';
        setTimeout(()=> copyShareBtn.textContent = 'Copy', 1800);
      }).catch(()=>{
        // fallback: select the input so user can manually copy
        try{ shareUrlInput.select(); alert('Press Ctrl+C to copy the link'); }catch(e){}
      });
    });
  }

  if(openShareBtn && shareUrlInput){
    openShareBtn.addEventListener('click', ()=>{
      const val = shareUrlInput.value;
      window.open(val, '_blank');
    });
  }

  if(shareModalClose){ shareModalClose.addEventListener('click', hideShareModal); }
  if(shareModalOverlay){ shareModalOverlay.addEventListener('click', hideShareModal); }
  // close on ESC
  document.addEventListener('keydown', (e)=>{ if(e.key === 'Escape') hideShareModal(); });
  
  document.getElementById('calculateBtn').addEventListener('click',calculateAndRender);
  document.getElementById('resetBtn').addEventListener('click',(e)=>{e.preventDefault();resetForm();});
  
  // initialize: prefer URL loanType, then saved localStorage, else default to 'home'
  const paramsInit = new URLSearchParams(window.location.search);
  const urlLoanType = paramsInit.get('loanType');
  const savedLoanType = (function(){ try{ return localStorage.getItem('emiLoanType'); }catch(e){ return null; } })();
  // load URL params to set input values (may call setLoanType if url has loanType)
  loadFromURL();
  // if URL did not provide loanType, apply saved or default
  if(!urlLoanType){
    setLoanType(savedLoanType || 'home');
  }
  // ensure start date is set (if URL didn't provide one)
  if(!document.getElementById('startDate').value){
    document.getElementById('startDate').value = new Date().toISOString().split('T')[0];
  }
  // render initial results/table/chart
  calculateAndRender();
});
