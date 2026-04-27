let allOrders = [];

document.getElementById('fetch-btn').addEventListener('click', async () => {
    const btn = document.getElementById('fetch-btn');
    const statusBox = document.getElementById('status-box');
    const progressContainer = document.getElementById('progress-container');
    const progressBar = document.getElementById('progress-bar');
    
    btn.disabled = true;
    progressContainer.style.display = 'block';
    statusBox.innerText = 'Initializing...';
    progressBar.style.width = '5%';

    allOrders = [];
    let page = 1;
    let totalPages = 1;
    let keepFetching = true;

    try {
        while (keepFetching && page <= totalPages) {
            statusBox.innerText = `Fetching page ${page} of ${totalPages > 1 ? totalPages : '?'}`;
            
            const res = await fetch(`https://www.zomato.com/webroutes/user/orders?page=${page}`);
            if (!res.ok) {
                if (res.status === 401 || res.status === 403) {
                    throw new Error("Unauthorized. Please log into Zomato.com in another tab");
                }
                throw new Error(`HTTP Error: ${res.status}`);
            }

            const data = await res.json();
            
            let parsedOrders = [];
            
            if (data.sections && data.sections.SECTION_USER_ORDER_HISTORY) {
                const history = data.sections.SECTION_USER_ORDER_HISTORY;
                if (history.totalPages) totalPages = history.totalPages;
                if (history.orderData) {
                    parsedOrders = Object.values(history.orderData);
                }
            } else if (data.entities && data.entities.ORDER) {
                parsedOrders = Object.values(data.entities.ORDER);
                totalPages = data.page_data?.sections?.SECTION_USER_ORDER_HISTORY?.totalPages || 5; 
            } else {
                parsedOrders = findOrdersInObject(data);
                totalPages = 1; 
            }

            if (parsedOrders.length === 0) {
                keepFetching = false;
            } else {
                allOrders = allOrders.concat(parsedOrders);
                progressBar.style.width = `${Math.min(100, (page / totalPages) * 100)}%`;
                page++;
                await new Promise(r => setTimeout(r, 1000));
            }
        }

        if (allOrders.length === 0) {
            throw new Error("No orders found or API structure changed.");
        }

        statusBox.innerText = `Successfully fetched ${allOrders.length} orders!`;
        progressBar.style.width = '100%';
        processData(allOrders);

    } catch (err) {
        console.error(err);
        statusBox.innerText = `Error: ${err.message}. Showing Demo Data instead.`;
        useMockData();
    } finally {
        btn.disabled = false;
    }
});

function findOrdersInObject(obj) {
    let results = [];
    let visited = new Set();
    
    function search(item) {
        if (!item || typeof item !== 'object' || visited.has(item)) return;
        visited.add(item);
        
        if ((item.totalCost || item.cost) && (item.restaurantName || item.resInfo?.name || item.res_name)) {
            results.push(item);
            return;
        }
        
        for (let key in item) {
            search(item[key]);
        }
    }
    
    search(obj);
    return results;
}

function processData(orders) {
    if (!orders || orders.length === 0) return;

    let totalSpent = 0;
    let maxOrder = 0;
    let monthlyData = {};
    let restaurantData = {};
    let minDate = null;
    let maxDate = null;

    orders.forEach(order => {
        let costStr = order.totalCost || order.cost || "0";
        if (typeof costStr === 'object') costStr = costStr.value || "0";
        let cost = parseFloat(String(costStr).replace(/[^\d.]/g, ''));
        if (isNaN(cost)) cost = 0;

        totalSpent += cost;
        if (cost > maxOrder) maxOrder = cost;

        let resName = "Unknown";
        if (order.restaurantName) resName = order.restaurantName;
        else if (order.resInfo && order.resInfo.name) resName = order.resInfo.name;
        else if (order.res_name) resName = order.res_name;

        if (!restaurantData[resName]) {
            restaurantData[resName] = { count: 0, spend: 0 };
        }
        restaurantData[resName].count += 1;
        restaurantData[resName].spend += cost;

        let dateStr = order.orderDate || order.deliveryDetails?.deliveryTime || order.date || new Date().toISOString();
        let dateObj = new Date(dateStr);
        if (isNaN(dateObj.getTime())) {
            let parts = String(dateStr).split(' ');
            if(parts.length >= 3) {
                dateObj = new Date(`${parts[0]} ${parts[1]} ${parts[2]}`);
            }
            if (isNaN(dateObj.getTime())) dateObj = new Date();
        }

        if (!minDate || dateObj < minDate) minDate = dateObj;
        if (!maxDate || dateObj > maxDate) maxDate = dateObj;

        let monthKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}`;
        if (!monthlyData[monthKey]) {
            monthlyData[monthKey] = 0;
        }
        monthlyData[monthKey] += cost;
    });

    document.getElementById('total-spent').innerText = `₹ ${totalSpent.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
    document.getElementById('total-orders').innerText = orders.length;
    document.getElementById('avg-order-value').innerText = `₹ ${(totalSpent / orders.length).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
    document.getElementById('max-order-value').innerText = `₹ ${maxOrder.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;

    if (minDate && maxDate) {
        document.getElementById('date-range').innerText = 
            `${minDate.toLocaleDateString()} - ${maxDate.toLocaleDateString()}`;
    }

    renderCharts(monthlyData, restaurantData);
}

let monthlyChartInstance = null;
let resChartInstance = null;

function renderCharts(monthlyData, restaurantData) {
    const sortedMonths = Object.keys(monthlyData).sort();
    const monthLabels = sortedMonths.map(m => {
        const [y, mo] = m.split('-');
        const date = new Date(y, parseInt(mo)-1, 1);
        return date.toLocaleString('default', { month: 'short', year: 'numeric' });
    });
    const monthValues = sortedMonths.map(m => monthlyData[m]);

    const ctxMonth = document.getElementById('monthlyChart').getContext('2d');
    if (monthlyChartInstance) monthlyChartInstance.destroy();
    
    let gradient = ctxMonth.createLinearGradient(0, 0, 0, 400);
    gradient.addColorStop(0, 'rgba(226, 55, 68, 0.5)');   
    gradient.addColorStop(1, 'rgba(226, 55, 68, 0.0)');

    monthlyChartInstance = new Chart(ctxMonth, {
        type: 'line',
        data: {
            labels: monthLabels,
            datasets: [{
                label: 'Monthly Spend (₹)',
                data: monthValues,
                borderColor: '#E23744',
                backgroundColor: gradient,
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#007AFF',
                pointBorderColor: '#fff',
                pointRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                y: { beginAtZero: true, grid: { color: '#2a2a35' }, ticks: { color: '#aaa' } },
                x: { grid: { display: false }, ticks: { color: '#aaa' } }
            }
        }
    });

    const resArray = Object.keys(restaurantData).map(k => ({
        name: k,
        spend: restaurantData[k].spend,
        count: restaurantData[k].count
    })).sort((a, b) => b.spend - a.spend);

    const top10 = resArray.slice(0, 10);

    const listEl = document.getElementById('top-restaurants-list');
    listEl.innerHTML = '';
    top10.forEach(r => {
        const li = document.createElement('li');
        li.innerHTML = `<span class="res-name">${r.name} (${r.count} orders)</span> <span class="res-amount">₹ ${r.spend.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>`;
        listEl.appendChild(li);
    });

    const top5 = resArray.slice(0, 5);
    const ctxRes = document.getElementById('restaurantsChart').getContext('2d');
    if (resChartInstance) resChartInstance.destroy();

    resChartInstance = new Chart(ctxRes, {
        type: 'doughnut',
        data: {
            labels: top5.map(r => r.name),
            datasets: [{
                data: top5.map(r => r.spend),
                backgroundColor: ['#E23744', '#007AFF', '#FFC107', '#4CAF50', '#9C27B0'],
                borderWidth: 0,
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'right',
                    labels: { color: '#ddd', padding: 20 }
                }
            },
            cutout: '70%'
        }
    });
}

function useMockData() {
    const mockData = [];
    const restaurants = ["Dominos Pizza", "Burger King", "KFC", "Subway", "Local Biryani", "Sushi Place", "Taco Bell"];
    const now = new Date();
    
    for (let i=0; i<85; i++) {
        let rDate = new Date(now.getTime() - Math.random() * 1000 * 3600 * 24 * 365);
        mockData.push({
            totalCost: Math.floor(Math.random() * 800) + 150,
            restaurantName: restaurants[Math.floor(Math.random() * restaurants.length)],
            orderDate: rDate.toISOString()
        });
    }
    processData(mockData);
}

// Automatically show demo data on load so it's not empty
useMockData();
