import express from "express";
import dotenv from "dotenv";

const app = express();
dotenv.config();

app.get("/auth", (req, res) => {
    console.log("Authorization Code - ", req.query.code);
     
    return res.json({
        message: "Authorization Successful",
        query: req.query
    })
});

app.listen(3000, () => {
    console.log('Server running on http://localhost:3000');
});
