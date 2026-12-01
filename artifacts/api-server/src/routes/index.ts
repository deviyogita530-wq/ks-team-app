import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import productsRouter from "./products";
import cartRouter from "./cart";
import adminRouter from "./admin";
import reelsRouter from "./reels";
import usersRouter from "./users";
import storageRouter from "./storage";
import videosRouter from "./videos";
import applicationsRouter from "./applications";
import postsRouter from "./posts";
import messagesRouter from "./messages";
import callsRouter from "./calls";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/auth", authRouter);
router.use("/products", productsRouter);
router.use("/cart", cartRouter);
router.use("/admin", adminRouter);
router.use("/reels", reelsRouter);
router.use("/users", usersRouter);
router.use(storageRouter);
router.use("/videos", videosRouter);
router.use("/applications", applicationsRouter);
router.use("/posts", postsRouter);
router.use("/messages", messagesRouter);
router.use("/calls", callsRouter);

export default router;
