const db = require('../config/db');

//shuultuur
exports.getAllProducts = async (req, res) => {
    try {
        const { search, category_id } = req.query;
        let query = 'SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE 1=1';
        const params = [];

        if (search) {
            query += ' AND p.name LIKE ?';
            params.push(`%${search}%`);
        }
        if (category_id) {
            query += ' AND p.category_id = ?';
            params.push(category_id);
        }

        const [products] = await db.query(query, params);
        res.json(products);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// bara nemh admin
exports.createProduct = async (req, res) => {
    try {
        const { category_id, name, price, stock, image_url, description } = req.body;
        const [result] = await db.query(
            'INSERT INTO products (category_id, name, price, stock, image_url, description) VALUES (?, ?, ?, ?, ?, ?)',
            [category_id, name, price, stock, image_url, description]
        );
        res.status(201).json({ message: 'Бараа амжилттай нэмэгдлээ', productId: result.insertId });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// bara zasah
exports.updateProduct = async (req, res) => {
    try {
        const { id } = req.params;
        const { category_id, name, price, stock, image_url, description } = req.body;
        await db.query(
            'UPDATE products SET category_id=?, name=?, price=?, stock=?, image_url=?, description=? WHERE id=?',
            [category_id, name, price, stock, image_url, description, id]
        );
        res.json({ message: 'Барааны мэдээлэл шинэчлэгдлээ' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ustgh
exports.deleteProduct = async (req, res) => {
    try {
        const { id } = req.params;
        await db.query('DELETE FROM products WHERE id = ?', [id]);
        res.json({ message: 'Бараа устгагдлаа' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};