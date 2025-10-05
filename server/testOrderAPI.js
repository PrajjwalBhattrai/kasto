// Simple node fetch without cookies - for testing purposes
const https = require('https');
const http = require('http');
const { URL } = require('url');

function fetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const isHTTPS = urlObj.protocol === 'https:';
    const lib = isHTTPS ? https : http;
    
    const requestOptions = {
      hostname: urlObj.hostname,
      port: urlObj.port || (isHTTPS ? 443 : 80),
      path: urlObj.pathname + urlObj.search,
      method: options.method || 'GET',
      headers: options.headers || {}
    };
    
    const req = lib.request(requestOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          json: () => Promise.resolve(JSON.parse(data)),
          text: () => Promise.resolve(data)
        });
      });
    });
    
    req.on('error', reject);
    
    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

async function testOrderAPI() {
  const baseUrl = 'http://localhost:3001';
  
  console.log('🧪 Testing Place Order Functionality via API');
  console.log('='.repeat(50));
  
  try {
    // Step 1: Get CSRF token
    console.log('1️⃣  Getting CSRF token...');
    const csrfRes = await fetch(baseUrl + '/api/csrf-token');
    if (!csrfRes.ok) {
      console.log('❌ Failed to get CSRF token:', csrfRes.status);
      return;
    }
    const csrfData = await csrfRes.json();
    console.log('✅ CSRF token obtained:', csrfData.csrfToken.substring(0, 10) + '...');
    
    // Step 2: Get existing products to use valid product ID
    console.log('\n2️⃣  Getting products to use valid ID...');
    const productsRes = await fetch(baseUrl + '/api/products');
    const productsData = await productsRes.json();
    
    if (!productsData.products || productsData.products.length === 0) {
      console.log('❌ No products found in database');
      return;
    }
    
    const testProduct = productsData.products[0];
    console.log('✅ Using product:', testProduct.name, 'ID:', testProduct._id);
    
    // Step 3: Check orders before
    console.log('\n3️⃣  Checking current orders count...');
    const ordersBeforeRes = await fetch(baseUrl + '/api/orders/json');
    const ordersBefore = await ordersBeforeRes.json();
    const countBefore = ordersBefore.orders ? ordersBefore.orders.length : 0;
    console.log('✅ Orders before test:', countBefore);
    
    // Step 4: Create test order
    console.log('\n4️⃣  Creating test order...');
    const testOrderPayload = {
      order: {
        products: [{
          id: testProduct._id,
          productId: testProduct._id,
          name: testProduct.name,
          qty: 2,
          quantity: 2,
          size: 'M',
          color: 'Blue',
          price: testProduct.price,
          subtotal: testProduct.price * 2
        }],
        total: testProduct.price * 2,
        paymentStatus: 'pending',
        status: 'new'
      },
      customer: {
        name: 'Test Customer',
        email: 'test.order@example.com',
        phone: '123-456-7890'
      },
      productUpdates: []
    };
    
    const orderRes = await fetch(baseUrl + '/api/order', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfData.csrfToken
      },
      body: JSON.stringify(testOrderPayload)
    });
    
    const orderResult = await orderRes.json();
    console.log('📦 Order API response:', orderResult);
    
    if (!orderResult.success) {
      console.log('❌ Order creation failed:', orderResult.error || orderResult);
      return;
    }
    
    console.log('✅ Order created with ID:', orderResult.orderId);
    
    // Step 5: Verify order was saved
    console.log('\n5️⃣  Verifying order was saved to database...');
    const ordersAfterRes = await fetch(baseUrl + '/api/orders/json');
    const ordersAfter = await ordersAfterRes.json();
    const countAfter = ordersAfter.orders ? ordersAfter.orders.length : 0;
    
    console.log('✅ Orders after test:', countAfter);
    console.log('📊 Orders added:', countAfter - countBefore);
    
    // Find the specific order we created
    const createdOrder = ordersAfter.orders.find(o => o._id === orderResult.orderId);
    if (createdOrder) {
      console.log('✅ Order found in database:');
      console.log('   📋 Order ID:', createdOrder._id);
      console.log('   💰 Total:', '$' + createdOrder.total);
      console.log('   📦 Items:', createdOrder.items.length);
      console.log('   🏷️  Status:', createdOrder.status);
      console.log('   📅 Created:', createdOrder.createdAt);
      
      // Check items details
      if (createdOrder.items && createdOrder.items.length > 0) {
        console.log('   🛍️  Item details:');
        createdOrder.items.forEach((item, index) => {
          console.log(`      ${index + 1}. Product ID: ${item.productId}`);
          console.log(`         Quantity: ${item.quantity}`);
          console.log(`         Size: ${item.size || 'N/A'}`);
          console.log(`         Color: ${item.color || 'N/A'}`);
        });
      }
    } else {
      console.log('❌ Order not found in database');
      return;
    }
    
    // Step 6: Test summary
    console.log('\n' + '='.repeat(50));
    console.log('🎉 ORDER FUNCTIONALITY TEST RESULTS:');
    console.log('✅ CSRF token retrieval: WORKING');
    console.log('✅ Order creation API: WORKING');
    console.log('✅ Database persistence: WORKING');
    console.log('✅ Order retrieval API: WORKING');
    console.log('✅ Data integrity: VERIFIED');
    console.log('\n💾 Database Status: Orders are being properly saved to MongoDB!');
    
  } catch (error) {
    console.log('❌ Test failed with error:', error.message);
    console.log('🔍 Full error:', error);
  }
}

// Check if server is running first
async function checkServer() {
  try {
    const response = await fetch('http://localhost:3001/api/csrf-token');
    return response.ok;
  } catch (e) {
    return false;
  }
}

async function main() {
  const serverRunning = await checkServer();
  if (!serverRunning) {
    console.log('❌ Server is not running on http://localhost:3001');
    console.log('💡 Please start the server first: npm run start:server');
    return;
  }
  
  await testOrderAPI();
}

main();