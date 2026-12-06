import express from "express";
import { staffOnly } from "../middlewares/userAuthMiddleware.js";
import { overview } from "../controller/dashboardController.js";

export const dashboardRouter = express.Router();
dashboardRouter.get("/overview", staffOnly, overview); // teachers get their own numbers only
