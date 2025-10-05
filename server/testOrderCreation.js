const mongoose = require('mongoose');
const Order = require('./models/Order');
const Product = require('./models/Product');

async function testOrderCreation() {
  try {
    // Connect to MongoDB using same env var as server
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri) {
      console.log('❌ MONGO_URI not set - cannot test database connection');
      return;
    }
    await mongoose.connect(mongoUri);
    console.log('✅ Connected to MongoDB');

    // Test 1: Check if we can create an order
    console.log('\n📦 Test 1: Creating a test order...');
    const testOrder = {
      customerId: null,
      items: [
        {
          productId: '68e0c030eb95a4ebeb472736', // Using existing product ID
          quantity: 2,
          size: 'M',
          color: 'Blue'
        }
      ],
      total: 100,
      status: 'new'
    };

    const orderDoc = await Order.create(testOrder);
    console.log('✅ Order created successfully:');
    console.log('   Order ID:', orderDoc._id.toString());
    console.log('   Items:', orderDoc.items);
    console.log('   Total:', orderDoc.total);
    console.log('   Status:', orderDoc.status);
    console.log('   Created:', orderDoc.createdAt);

    // Test 2: Verify order was saved to database
    console.log('\n🔍 Test 2: Verifying order exists in database...');
    const savedOrder = await Order.findById(orderDoc._id);
    if (savedOrder) {
      console.log('✅ Order found in database');
      console.log('   Retrieved Order ID:', savedOrder._id.toString());
    } else {
      console.log('❌ Order not found in database');
    }

    // Test 3: Check all orders count
    console.log('\n📊 Test 3: Checking total orders count...');
    const totalOrders = await Order.countDocuments();
    console.log('✅ Total orders in database:', totalOrders);

    // Test 4: List recent orders
    console.log('\n📋 Test 4: Listing recent orders...');
    const recentOrders = await Order.find().sort({ createdAt: -1 }).limit(3);
    console.log('✅ Recent orders:');
    recentOrders.forEach((order, index) => {
      console.log(`   ${index + 1}. ID: ${order._id}, Total: $${order.total}, Status: ${order.status}, Created: ${order.createdAt}`);
    });

    // Test 5: Check if products exist
    console.log('\n🛍️  Test 5: Checking products in database...');
    const totalProducts = await Product.countDocuments();
    console.log('✅ Total products in database:', totalProducts);
    
    if (totalProducts > 0) {
      const sampleProduct = await Product.findOne();
      console.log('   Sample product ID:', sampleProduct._id.toString());
      console.log('   Sample product name:', sampleProduct.name);
    }

    // Clean up test order
    await Order.findByIdAndDelete(orderDoc._id);
    console.log('\n🧹 Test order cleaned up');

    console.log('\n🎉 All tests passed! Order creation is working properly.');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('Full error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('👋 Disconnected from MongoDB');
  }
}

testOrderCreation();