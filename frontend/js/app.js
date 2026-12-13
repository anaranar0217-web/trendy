const API_URL = 'http://localhost:3000/api/products';

// 1. Backendes jagsalt tatah
async function fetchProducts(search = '', categoryId = '') {
    try {
        let url = `${API_URL}?search=${encodeURIComponent(search)}`;
        if (categoryId) {
            url += `&category_id=${categoryId}`;
        }

        const response = await fetch(url);
        const products = await response.json();
        displayProducts(products);
    } catch (error) {
        console.error('Барааны мэдээлэл татахад алдаа гарлаа:', error);
    }
}

// 2. baraag web deer haruulah
function displayProducts(products) {
    const productList = document.getElementById('product-list');
    productList.innerHTML = '';

    if (products.length === 0) {
        productList.innerHTML = '<p>Бараа олдсонгүй.</p>';
        return;
    }

    products.forEach(product => {
        const card = document.createElement('div');
        card.className = 'product-card';
    
        const safeName = product.name.replace(/'/g, "\\'");
        
        card.innerHTML = `
            <img src="${product.image_url || 'https://via.placeholder.com/150'}" alt="${product.name}">
            <h3>${product.name}</h3>
            <p class="price">${Number(product.price).toLocaleString()} ₮</p>
            <button onclick="addToCart(${product.id}, '${safeName}', ${product.price}, '${product.image_url || ''}')">Сагсанд хийх</button>
        `;
        productList.appendChild(card);
    });
}

// 3. hailt bolon shuuh
document.getElementById('search-btn').addEventListener('click', () => {
    const searchValue = document.getElementById('search-input').value;
    const categoryValue = document.getElementById('category-select').value;
    fetchProducts(searchValue, categoryValue);
});

// 4. huudas ajlhd baraag avh
document.addEventListener('DOMContentLoaded', () => {
    fetchProducts();
});
// sagsnii toog haruulah
function updateCartCount() {
    const cart = JSON.parse(localStorage.getItem('cart')) || [];
    const totalCount = cart.reduce((sum, item) => sum + item.quantity, 0);
    const cartCountEl = document.getElementById('cart-count');
    if (cartCountEl) {
        cartCountEl.textContent = totalCount;
    }
}

// sagsand nemh 
function addToCart(id, name, price, image_url) {
    let cart = JSON.parse(localStorage.getItem('cart')) || [];
    
    // umnu sagsand bga esehiig shalgah
    const existingItem = cart.find(item => item.product_id === id);
    
    if (existingItem) {
        existingItem.quantity += 1;
    } else {
        cart.push({
            product_id: id,
            name: name,
            price: Number(price),
            image_url: image_url,
            quantity: 1
        });
    }
    
    localStorage.setItem('cart', JSON.stringify(cart));
    updateCartCount();
    alert(`"${name}" сагсанд нэмэгдлээ!`);
}

// sagsni update haruulah
updateCartCount();

// Nevtersen hereglegchiig shalgah
function checkAuthStatus() {
    const user = JSON.parse(localStorage.getItem('user'));
    const authLink = document.getElementById('auth-link');

    if (user && authLink) {
        authLink.textContent = `${user.name} (Гарах)`;
        authLink.href = '#';
        authLink.addEventListener('click', (e) => {
            e.preventDefault();
            if (confirm('Системээс гарах уу?')) {
                localStorage.removeItem('token');
                localStorage.removeItem('user');
                window.location.reload();
            }
        });
    }
}

checkAuthStatus();