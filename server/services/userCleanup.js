import userModel from "../model/userModel.js";
import classSchedule from "../model/classesScheduleDetails.js";
import ExtraClass from "../model/extraClassModel.js";
import ClassNote from "../model/classNoteModel.js";
import { Payment } from "../model/paymentModel.js";
import { ChatMessage, ChatReadState, ChatThread } from "../model/chatModel.js";
import { QuestionAssignment } from "../model/codeQuestionModel.js";
import Homework from "../model/homeworkModel.js";
import Note from "../model/notesModel.js";
import Project from "../model/ProjectModel.js";
import CodeSave from "../model/codeSaveModel.js";
import Game from "../model/gameModel.js";
import Rating from "../model/reviewModel.js";
import LegacyChat from "../model/CommonEditor.js";
import { destroyAsset } from "./cloudinaryService.js";

// Can this account be removed right now? Returns a message when not, otherwise null.
export async function deleteBlocker(target, actorId) {
  if (String(target._id) === String(actorId)) return "You cannot delete your own account.";
  if (target.userType === "admin") {
    const admins = await userModel.countDocuments({ userType: "admin" });
    if (admins <= 1) return "There must always be at least one admin.";
  }
  if (target.userType !== "student") {
    // a teacher who still has upcoming classes must be replaced first, otherwise those classes would have no teacher
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const id = String(target._id);
    const [sched, extra] = await Promise.all([
      classSchedule.countDocuments({ instructorId: id, classDate: { $gte: today } }),
      ExtraClass.countDocuments({ instructorId: id, classDate: { $gte: today }, status: "scheduled" }),
    ]);
    if (sched + extra > 0) {
      return `${target.name} still teaches ${sched + extra} upcoming class(es). Give those classes to another teacher (or delete them) first, then delete the account.`;
    }
  }
  return null;
}

const safe = async (label, fn, report) => {
  try {
    const r = await fn();
    const n = r?.deletedCount ?? r?.modifiedCount ?? 0;
    if (n) report[label] = n;
  } catch (e) {
    console.error(`deleteUser cleanup (${label}):`, e.message);
    report.errors = [...(report.errors || []), `${label}: ${e.message}`];
  }
};

// Deletes the account and EVERYTHING that belongs to it. Returns a small report of what was removed.
export async function deleteUserAndData(target) {
  const id = String(target._id);
  const report = {};
  const assets = []; // [publicId, resourceType] to remove from Cloudinary afterwards

  if (target.avatar?.publicId) assets.push([target.avatar.publicId, "image"]);

  // ---- files that will disappear with their documents
  const [chatFiles, hwFiles] = await Promise.all([
    ChatMessage.find({ senderId: id, "file.publicId": { $exists: true } }).select("file").lean(),
    Homework.find({ studentId: id }).select("submission files file").lean(),
  ]);
  chatFiles.forEach((m) => m.file?.publicId && assets.push([m.file.publicId, m.file.resourceType || "image"]));
  hwFiles.forEach((h) => {
    const list = [h.file, ...(Array.isArray(h.files) ? h.files : []), ...(Array.isArray(h.submission?.files) ? h.submission.files : [])];
    list.forEach((f) => f?.publicId && assets.push([f.publicId, f.resourceType || "raw"]));
  });

  // ---- classes: leave the batch; classes that had only this student are removed
  await safe("classes removed from the student's schedule", async () => {
    const own = await classSchedule.find({ studentsEnrolled: id }).select("studentsEnrolled").lean();
    const alone = own.filter((c) => (c.studentsEnrolled || []).map(String).every((s) => s === id)).map((c) => c._id);
    if (alone.length) await classSchedule.deleteMany({ _id: { $in: alone } });
    return classSchedule.updateMany({ studentsEnrolled: id }, { $pull: { studentsEnrolled: id } });
  }, report);
  await safe("extra / substitute classes", async () => {
    const own = await ExtraClass.find({ studentsEnrolled: id }).select("studentsEnrolled").lean();
    const alone = own.filter((c) => (c.studentsEnrolled || []).map(String).every((s) => s === id)).map((c) => c._id);
    if (alone.length) await ExtraClass.deleteMany({ _id: { $in: alone } });
    return ExtraClass.updateMany({ studentsEnrolled: id }, { $pull: { studentsEnrolled: id, attendance: { studentId: id }, paidBy: { studentId: id } } });
  }, report);
  await safe("class notes (access removed)", () => ClassNote.updateMany({ studentsEnrolled: id }, { $pull: { studentsEnrolled: id } }), report);

  // ---- money
  await safe("payments / receipts", () => Payment.deleteMany({ studentId: id }), report);

  // ---- chat
  await safe("chat messages", () => ChatMessage.deleteMany({ $or: [{ senderId: id }, { room: new RegExp(`^dm:(${id}:|[0-9a-f]{24}:${id}$)`, "i") }] }), report);
  await safe("chat conversations", () => ChatThread.deleteMany({ $or: [{ studentId: id }, { teacherId: id }] }), report);
  await safe("chat read markers", () => ChatReadState.deleteMany({ userId: id }), report);
  await safe("old community chat", () => LegacyChat.deleteMany({ userId: id }), report);

  // ---- learning data
  await safe("homework", () => Homework.deleteMany({ studentId: id }), report);
  await safe("notes", () => Note.deleteMany({ studentId: id }), report);
  await safe("coding questions", () => QuestionAssignment.deleteMany({ studentId: id }), report);
  await safe("projects", () => Project.deleteMany({ studentId: id }), report);
  await safe("saved code", () => CodeSave.deleteMany({ userId: id }), report);
  await safe("game results", () => Game.deleteMany({ userId: id }), report);
  await safe("reviews", () => Rating.deleteMany({ userId: id }), report);

  // ---- the account itself
  await userModel.deleteOne({ _id: id });
  report.account = 1;

  // Cloudinary cleanup is best effort and never blocks the deletion
  Promise.allSettled(assets.map(([pid, type]) => destroyAsset(pid, type))).catch(() => {});
  return report;
}
