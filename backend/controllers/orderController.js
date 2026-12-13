const db = require('../config/db');

// shine zahialga uusgeh
exports.createOrder = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { user_id, total_price, items } = req.body;

        // 1. orders table ruu zahialga uusgeh
        const [orderResult] = await connection.query(
            'INSERT INTO orders (user_id, total_price, status) VALUES (?, ?, ?)',
            [user_id, total_price, 'pending']
        );
        const orderId = orderResult.insertId;

        // 2. order_items table ruu zahialgiin itemuud nemh
        for (const item of items) {
            await connection.query(
                'INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)',
                [orderId, item.product_id, item.quantity, item.price]
            );
            await connection.query(
                'UPDATE products SET stock = stock - ? WHERE id = ?',
                [item.quantity, item.product_id]
            );
        }

        await connection.commit();
        res.status(201).json({ message: 'Захиалга амжилттай үүслээ', orderId });
    } catch (error) {
        await connection.rollback();
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

// user-iin zahialguudig avah
exports.getUserOrders = async (req, res) => {
    try {
        const [orders] = await db.query(
            'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC',
            [req.params.userId]
        );
        res.json(orders);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// bvх zahialguudig avah (admin)
exports.getAllOrders = async (req, res) => {
    try {
        const [orders] = await db.query(
            `SELECT orders.*, users.name AS user_name 
             FROM orders 
             JOIN users ON orders.user_id = users.id 
             ORDER BY orders.created_at DESC`
        );
        res.json(orders);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};