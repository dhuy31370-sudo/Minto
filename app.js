import { firebaseConfig } from "./firebase-config.js";

const firebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.apiKey !== "YOUR_API_KEY" &&
    firebaseConfig.projectId &&
    firebaseConfig.projectId !== "YOUR_PROJECT_ID",
);

let firebaseModules = null;
let auth = null;
let db = null;
let currentUser = null;
let tasks = [];
let habits = [];
let rewards = [];
let redemptions = [];
let profile = { name: "An Nguyễn", email: "" };
let overviewFilter = "all";
let authMode = "login";
let unsubscribeTasks = null;
let unsubscribeHabits = null;
let unsubscribeProfile = null;
let unsubscribeRewards = null;
let unsubscribeRedemptions = null;
let toastTimer;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const elements = {
  sidebar: $("#sidebar"),
  sidebarBackdrop: $("#sidebar-backdrop"),
  gate: $("#auth-gate"),
  taskModal: $("#task-modal"),
  habitModal: $("#habit-modal"),
  authModal: $("#auth-modal"),
  taskForm: $("#task-form"),
  habitForm: $("#habit-form"),
  authForm: $("#auth-form"),
  overviewList: $("#overview-task-list"),
  manageList: $("#manage-task-list"),
  habitList: $("#habit-list"),
};

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function dateOffset(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateString(date);
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast${type === "error" ? " error" : ""}`;
  toast.textContent = message;
  $("#toast-region").append(toast);
  window.setTimeout(() => toast.remove(), 3400);
}

function setBusy(button, busy, label) {
  if (busy) {
    button.dataset.originalLabel = button.textContent;
    button.disabled = true;
    button.textContent = label;
  } else {
    button.disabled = false;
    button.textContent = button.dataset.originalLabel || label;
    delete button.dataset.originalLabel;
  }
}

function getTaskPath(taskId) {
  return firebaseModules.doc(db, "users", currentUser.uid, "tasks", taskId);
}

function getTaskCollection() {
  return firebaseModules.collection(db, "users", currentUser.uid, "tasks");
}

function getHabitPath(habitId) {
  return firebaseModules.doc(db, "users", currentUser.uid, "habits", habitId);
}

function getHabitCollection() {
  return firebaseModules.collection(db, "users", currentUser.uid, "habits");
}

function getUserPath() {
  return firebaseModules.doc(db, "users", currentUser.uid);
}

function getRewardPath(rewardId) {
  return firebaseModules.doc(db, "users", currentUser.uid, "rewards", rewardId);
}

function getRewardCollection() {
  return firebaseModules.collection(db, "users", currentUser.uid, "rewards");
}

function getRedemptionCollection() {
  return firebaseModules.collection(db, "users", currentUser.uid, "redemptions");
}

function loadDemoTasks() {
  try {
    const saved = localStorage.getItem("minto-demo-tasks");
    if (saved === null) {
      const now = Date.now();
      return [
        { id: makeId(), title: "Ôn tập chương Hàm số", description: "Xem lại ghi chú và làm 5 bài tập mẫu.", dueDate: dateOffset(0), category: "Học tập", difficulty: "hard", priority: "high", completed: false, createdAt: now },
        { id: makeId(), title: "Hoàn thành bài thuyết trình nhóm", description: "Chốt nội dung slide trước buổi họp.", dueDate: dateOffset(1), category: "Học tập", difficulty: "medium", priority: "medium", completed: false, createdAt: now - 1000 },
        { id: makeId(), title: "Đi bộ 20 phút", description: "Một khoảng nghỉ ngắn để nạp lại năng lượng.", dueDate: dateOffset(2), category: "Sức khỏe", difficulty: "easy", priority: "low", completed: true, completedAt: localDateString(), createdAt: now - 2000 },
      ];
    }
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("Could not read demo tasks from localStorage.", error);
    showToast("Không thể đọc dữ liệu demo trên thiết bị này.", "error");
    return [];
  }
}

function saveDemoTasks() {
  try {
    localStorage.setItem("minto-demo-tasks", JSON.stringify(tasks));
    return true;
  } catch (error) {
    console.error("Could not save demo tasks to localStorage.", error);
    showToast("Không thể lưu dữ liệu. Kiểm tra dung lượng trình duyệt.", "error");
    return false;
  }
}

function loadDemoList(key) {
  try {
    const saved = localStorage.getItem(key);
    const parsed = saved ? JSON.parse(saved) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error(`Could not read ${key} from localStorage.`, error);
    showToast("Không thể đọc dữ liệu demo trên thiết bị này.", "error");
    return [];
  }
}

function saveDemoList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
    return true;
  } catch (error) {
    console.error(`Could not save ${key} to localStorage.`, error);
    showToast("Không thể lưu dữ liệu. Kiểm tra dung lượng trình duyệt.", "error");
    return false;
  }
}

function saveDemoProfile() {
  return saveDemoList("minto-demo-profile", profile);
}

function pointsForDifficulty(difficulty) {
  return difficulty === "hard" ? 3 : difficulty === "easy" ? 1 : 2;
}

function difficultyLabel(difficulty) {
  return difficulty === "hard" ? "Khó" : difficulty === "easy" ? "Dễ" : "Vừa";
}

function timestampMillis(value) {
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.toDate === "function") return value.toDate().getTime();
  return Number(value) || 0;
}

function getGreetingName() {
  return (profile.name || profile.email?.split("@")[0] || "bạn").trim().split(/\s+/)[0];
}

function updateProfileUI() {
  const displayName = profile.name || currentUser?.displayName || "An Nguyễn";
  const email = profile.email || currentUser?.email || "Không gian cá nhân";
  const firstLetter = (displayName.trim()[0] || "A").toLocaleUpperCase("vi");
  $("#sidebar-name").textContent = displayName;
  $("#sidebar-email").textContent = email;
  $("#top-user-name").textContent = displayName.split(/\s+/)[0];
  $("#welcome-name").textContent = getGreetingName();
  $("#sidebar-avatar").textContent = firstLetter;
  $("#top-avatar").textContent = firstLetter;
  $("#profile-avatar").textContent = firstLetter;
  $("#profile-display-name").textContent = displayName;
  $("#profile-display-email").textContent = email;
  $("#profile-name").value = displayName;
  $("#profile-email").value = currentUser?.email || profile.email || "";
  $("#auth-action").textContent = currentUser ? "Đăng xuất" : "Đăng nhập / đăng ký";
  $("#sidebar-logout").classList.toggle("hidden", !currentUser);
  $("#points-balance").textContent = Number(profile.points) || 0;
  $("#reward-balance").textContent = Number(profile.points) || 0;
  $("#point-nav-count").textContent = Number(profile.points) || 0;
}

function formatDueDate(dateValue) {
  if (!dateValue) return "Chưa đặt hạn";
  const [year, month, day] = dateValue.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const today = localDateString();
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = localDateString(tomorrowDate);
  if (dateValue === today) return "Hôm nay";
  if (dateValue === tomorrow) return "Ngày mai";
  return new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "short" }).format(date);
}

function isOverdue(task) {
  return Boolean(task.dueDate && task.dueDate < localDateString() && !task.completed);
}

function taskProgressToday(task) {
  if (task.completed) return 100;
  if (task.progressDate !== localDateString()) return 0;
  const progress = Number(task.dailyProgress);
  return Number.isFinite(progress) ? Math.min(100, Math.max(0, Math.round(progress))) : 0;
}

function sortedTasks(list = tasks) {
  return [...list].sort((a, b) => {
    if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

function renderStats() {
  const pending = tasks.filter((task) => !task.completed);
  const done = tasks.filter((task) => task.completed);
  const priority = pending.filter((task) => task.priority === "high");
  const dueToday = tasks.filter((task) => task.dueDate === localDateString());
  const dailyProgressTotal = dueToday.reduce((sum, task) => sum + taskProgressToday(task), 0);
  const dailyPercentage = dueToday.length ? Math.round(dailyProgressTotal / dueToday.length) : 0;
  const dailyProgressRing = $("#daily-progress-ring");

  $("#stat-todo").textContent = pending.length;
  $("#stat-done").textContent = done.length;
  $("#stat-priority").textContent = priority.length;
  $("#daily-progress-percent").textContent = `${dailyPercentage}%`;
  $("#daily-progress-copy").textContent = dueToday.length
    ? `${dueToday.length} công việc hôm nay`
    : "Chưa có việc hôm nay";
  dailyProgressRing.style.setProperty("--progress", `${dailyPercentage}%`);
  dailyProgressRing.setAttribute("aria-valuenow", String(dailyPercentage));
  dailyProgressRing.setAttribute("aria-label", `Tiến độ trung bình hôm nay: ${dailyPercentage}% trên ${dueToday.length} công việc.`);
  $("#stat-todo-copy").textContent = pending.length ? `${pending.length} việc đang chờ bạn` : "Cùng bắt đầu nhé";
  $("#task-count").textContent = pending.length;
  $("#filter-all-count").textContent = tasks.length;
  $("#manage-total").textContent = `${tasks.length} mục`;
  $("#focus-message").textContent = done.length ? "Bạn đang làm rất tốt!" : "Khởi đầu thật nhẹ nhàng";
  $("#focus-submessage").textContent = done.length
    ? `Bạn đã hoàn thành ${done.length} việc. Tiếp tục phát huy nhé.`
    : "Hoàn thành một việc nhỏ hôm nay nhé.";
}

function taskDateString(value) {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = typeof value?.toDate === "function" ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : localDateString(date);
}

function getWeeklyProgress() {
  const now = new Date();
  const today = localDateString(now);
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const dates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return { key: localDateString(date), label: ["T2", "T3", "T4", "T5", "T6", "T7", "CN"][index] };
  });
  const weekStart = dates[0].key;
  const weekEnd = dates[6].key;
  const weekTasks = tasks.filter((task) => {
    const created = taskDateString(task.createdAt);
    const due = task.dueDate || "";
    return (created >= weekStart && created <= weekEnd) || (due >= weekStart && due <= weekEnd);
  });
  const days = dates.map((day) => {
    if (day.key > today) return { ...day, percentage: null, completed: 0 };
    const completed = weekTasks.filter((task) => {
      if (!task.completed) return false;
      const completedDate = taskDateString(task.completedAt) || taskDateString(task.createdAt) || weekStart;
      return completedDate <= day.key;
    }).length;
    return {
      ...day,
      completed,
      percentage: weekTasks.length ? Math.round((completed / weekTasks.length) * 100) : 0,
    };
  });
  return { days, total: weekTasks.length };
}

function renderWeeklySummary() {
  const { days, total } = getWeeklyProgress();
  const currentDay = days.find((day) => day.key === localDateString());
  const percentage = currentDay?.percentage || 0;
  const completed = currentDay?.completed || 0;
  const summary = total ? `${completed} / ${total} việc hoàn thành đến hôm nay` : "Chưa có công việc trong tuần này";
  $("#weekly-current-percent").textContent = `${percentage}%`;
  $("#weekly-progress-copy").textContent = summary;
  $("#weekly-focus-percent").textContent = `${percentage}%`;
  $("#weekly-focus-fill").style.width = `${percentage}%`;
  $("#weekly-focus-copy").textContent = `${completed} / ${total} công việc`;
  $("#weekly-progress-chart").setAttribute("aria-label", `Tiến độ công việc tuần này: ${percentage}% hôm nay; ${summary}.`);
  $("#weekly-progress-chart").innerHTML = days.map((day) => {
    const value = day.percentage;
    const label = value === null ? "–" : `${value}%`;
    const height = value === null ? 0 : value;
    const dayTitle = value === null ? `${day.label}: chưa đến ngày` : `${day.label}: ${value}% hoàn thành`;
    return `<div class="week-bar-column${day.key === localDateString() ? " is-today" : ""}" title="${dayTitle}">
      <span class="week-bar-value">${label}</span>
      <span class="week-bar-track"><span class="week-bar-fill" style="height:${height}%"></span></span>
      <span class="week-bar-day">${day.label}</span>
    </div>`;
  }).join("");
}

function formatRedemptionDate(value) {
  const date = typeof value?.toDate === "function" ? value.toDate() : new Date(value || Date.now());
  return new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function renderRewards() {
  const sortedRewards = [...rewards].sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt));
  $("#reward-total").textContent = `${rewards.length} phần quà`;
  $("#reward-list").innerHTML = sortedRewards.map((reward) => {
    const cost = Number(reward.cost) || 0;
    const canRedeem = (Number(profile.points) || 0) >= cost;
    return `
      <article class="reward-card" data-reward-id="${escapeHTML(reward.id)}">
        <div class="reward-card-top">
          <span class="reward-gift-icon">✦</span>
          <div class="reward-card-actions"><button class="mini-action" data-reward-action="edit" aria-label="Sửa phần quà">✎</button><button class="mini-action" data-reward-action="delete" aria-label="Xóa phần quà">×</button></div>
        </div>
        <h3>${escapeHTML(reward.name)}</h3>
        <p>${escapeHTML(reward.description || "Một phần thưởng do bạn tự chọn.")}</p>
        <div class="reward-card-footer"><span class="reward-cost"><span>✦</span>${cost} điểm</span><button class="reward-redeem" data-reward-action="redeem" ${canRedeem ? "" : "disabled"}>${canRedeem ? "Đổi quà" : "Chưa đủ điểm"}</button></div>
      </article>
    `;
  }).join("");
  $("#rewards-empty").classList.toggle("hidden", rewards.length > 0);
  $("#reward-list").classList.toggle("hidden", rewards.length === 0);

  const history = [...redemptions].sort((a, b) => {
    return timestampMillis(b.redeemedAt) - timestampMillis(a.redeemedAt);
  }).slice(0, 8);
  $("#redemption-history").innerHTML = history.map((entry) => `
    <div class="redemption-row">
      <span class="redemption-icon">✦</span>
      <span class="redemption-info"><strong>${escapeHTML(entry.rewardName || "Phần quà")}</strong><span>${escapeHTML(formatRedemptionDate(entry.redeemedAt))}</span></span>
      <span class="redemption-cost">−${Number(entry.cost) || 0} điểm</span>
    </div>
  `).join("");
  $("#redemption-empty").classList.toggle("hidden", redemptions.length > 0);
  $("#redemption-history").classList.toggle("hidden", redemptions.length === 0);
}

function renderHabits() {
  const today = localDateString();
  const completedCount = habits.filter((habit) => habit.completedDate === today).length;
  $("#habit-nav-count").textContent = String(habits.length);
  $("#habit-today-summary").textContent = `${completedCount} / ${habits.length} hôm nay`;
  elements.habitList.innerHTML = habits.map((habit) => {
    const completedToday = habit.completedDate === today;
    return `
      <article class="habit-card${completedToday ? " is-complete" : ""}" data-habit-id="${escapeHTML(habit.id)}">
        <button class="habit-check${completedToday ? " is-done" : ""}" type="button" data-habit-action="toggle" aria-pressed="${completedToday}" aria-label="${completedToday ? "Bỏ đánh dấu hoàn thành hôm nay" : "Đánh dấu hoàn thành hôm nay"}">${completedToday ? "✓" : ""}</button>
        <div class="habit-card-content">
          <div class="habit-card-heading">
            <div class="habit-card-title"><h3>${escapeHTML(habit.name)}</h3><span class="habit-frequency">Hằng ngày</span></div>
            <div class="habit-card-actions"><button class="mini-action" type="button" data-habit-action="edit" aria-label="Chỉnh sửa thói quen">✎</button><button class="mini-action" type="button" data-habit-action="delete" aria-label="Xóa thói quen">×</button></div>
          </div>
          <p class="habit-description">${escapeHTML(habit.description || "Lặp lại mỗi ngày để duy trì thói quen.")}</p>
          <div class="habit-card-footer"><span class="habit-difficulty">${difficultyLabel(habit.difficulty || "medium")} · +${pointsForDifficulty(habit.difficulty || "medium")} điểm mỗi ngày</span><span class="habit-status${completedToday ? " is-done" : ""}">${completedToday ? "Đã hoàn thành hôm nay" : "Chưa hoàn thành hôm nay"}</span></div>
        </div>
      </article>
    `;
  }).join("");
  $("#habits-empty").classList.toggle("hidden", habits.length > 0);
  elements.habitList.classList.toggle("hidden", habits.length === 0);
}

function openHabitModal(habit = null) {
  elements.habitForm.reset();
  $("#habit-id").value = habit?.id || "";
  $("#habit-name").value = habit?.name || "";
  $("#habit-description").value = habit?.description || "";
  $("#habit-difficulty").value = habit?.difficulty || "medium";
  $("#habit-modal-title").textContent = habit ? "Chỉnh sửa thói quen" : "Tạo thói quen";
  $("#save-habit-button").textContent = habit ? "Lưu thay đổi" : "Lưu thói quen";
  elements.habitModal.classList.remove("hidden");
  window.setTimeout(() => $("#habit-name").focus(), 0);
}

async function saveHabit(event) {
  event.preventDefault();
  const id = $("#habit-id").value;
  const existing = habits.find((habit) => habit.id === id);
  const data = {
    name: $("#habit-name").value.trim(),
    description: $("#habit-description").value.trim(),
    difficulty: $("#habit-difficulty").value,
    createdAt: existing?.createdAt || Date.now(),
    completedDate: existing?.completedDate || "",
    pointsAwardedDate: existing?.pointsAwardedDate || "",
  };
  if (!data.name) return;

  const button = $("#save-habit-button");
  setBusy(button, true, "Đang lưu...");
  try {
    if (firebaseConfigured) {
      if (!currentUser) throw new Error("A signed-in Firebase user is required.");
      if (id) await firebaseModules.updateDoc(getHabitPath(id), data);
      else await firebaseModules.setDoc(firebaseModules.doc(getHabitCollection(), makeId()), data);
    } else {
      if (id) habits = habits.map((habit) => habit.id === id ? { ...data, id } : habit);
      else habits = [{ ...data, id: makeId() }, ...habits];
      if (!saveDemoList("minto-demo-habits", habits)) return;
      renderHabitViews();
    }
    closeModals();
    showToast(id ? "Thói quen đã được cập nhật." : "Đã thêm thói quen hằng ngày.");
  } catch (error) {
    console.error("Could not save habit.", error);
    showToast("Không thể lưu thói quen. Vui lòng thử lại.", "error");
  } finally {
    setBusy(button, false, "Lưu thói quen");
  }
}

async function deleteHabit(habit) {
  if (!window.confirm(`Xóa thói quen "${habit.name}"?`)) return;
  try {
    if (firebaseConfigured) {
      if (!currentUser) throw new Error("A signed-in Firebase user is required.");
      await firebaseModules.deleteDoc(getHabitPath(habit.id));
    } else {
      habits = habits.filter((item) => item.id !== habit.id);
      if (!saveDemoList("minto-demo-habits", habits)) return;
      renderHabitViews();
    }
    showToast("Đã xóa thói quen.");
  } catch (error) {
    console.error("Could not delete habit.", error);
    showToast("Không thể xóa thói quen. Vui lòng thử lại.", "error");
  }
}

async function toggleHabit(habitId) {
  const habit = habits.find((item) => item.id === habitId);
  if (!habit) return;
  const today = localDateString();

  try {
    if (firebaseConfigured) {
      if (!currentUser) throw new Error("A signed-in Firebase user is required.");
      const habitReference = getHabitPath(habitId);
      const userReference = getUserPath();
      const result = await firebaseModules.runTransaction(db, async (transaction) => {
        const habitSnapshot = await transaction.get(habitReference);
        if (!habitSnapshot.exists()) throw new Error("Habit no longer exists.");
        const currentHabit = habitSnapshot.data();
        const completedToday = currentHabit.completedDate === today;
        if (completedToday) {
          transaction.update(habitReference, { completedDate: "" });
          return { completedToday: false, earned: 0, balance: Number(profile.points) || 0 };
        }

        const earned = currentHabit.pointsAwardedDate === today
          ? 0
          : pointsForDifficulty(currentHabit.difficulty || "medium");
        let balance = Number(profile.points) || 0;
        if (earned) {
          const userSnapshot = await transaction.get(userReference);
          balance = Number(userSnapshot.data()?.points) || 0;
        }
        transaction.update(habitReference, {
          completedDate: today,
          ...(earned ? { pointsAwardedDate: today } : {}),
        });
        if (earned) transaction.set(userReference, { points: balance + earned }, { merge: true });
        return { completedToday: true, earned, balance: balance + earned };
      });

      if (result.earned) {
        profile.points = result.balance;
        updateProfileUI();
      }
      renderHabitViews();
      showToast(result.earned
        ? `Thói quen hoàn thành! Bạn nhận được +${result.earned} điểm.`
        : result.completedToday ? "Đã đánh dấu hoàn thành hôm nay." : "Đã bỏ đánh dấu hôm nay.");
    } else {
      const completedToday = habit.completedDate === today;
      const earned = !completedToday && habit.pointsAwardedDate !== today
        ? pointsForDifficulty(habit.difficulty || "medium")
        : 0;
      habits = habits.map((item) => item.id === habitId ? {
        ...item,
        completedDate: completedToday ? "" : today,
        ...(!completedToday && earned ? { pointsAwardedDate: today } : {}),
      } : item);
      if (earned) profile.points = (Number(profile.points) || 0) + earned;
      if (!saveDemoList("minto-demo-habits", habits)) return;
      if (earned && !saveDemoProfile()) return;
      if (earned) updateProfileUI();
      renderHabitViews();
      showToast(earned
        ? `Thói quen hoàn thành! Bạn nhận được +${earned} điểm.`
        : completedToday ? "Đã bỏ đánh dấu hôm nay." : "Đã đánh dấu hoàn thành hôm nay.");
    }
  } catch (error) {
    console.error("Could not update habit check-in.", error);
    showToast("Không thể cập nhật thói quen. Vui lòng thử lại.", "error");
  }
}

function handleHabitAction(event) {
  const button = event.target.closest("[data-habit-action]");
  const card = event.target.closest("[data-habit-id]");
  if (!button || !card) return;
  const habit = habits.find((item) => item.id === card.dataset.habitId);
  if (!habit) return;
  if (button.dataset.habitAction === "toggle") toggleHabit(habit.id);
  if (button.dataset.habitAction === "edit") openHabitModal(habit);
  if (button.dataset.habitAction === "delete") deleteHabit(habit);
}

function overviewTasks() {
  let list = sortedTasks();
  if (overviewFilter === "today") list = list.filter((task) => task.dueDate === localDateString());
  if (overviewFilter === "upcoming") list = list.filter((task) => task.dueDate > localDateString() && !task.completed);
  return list.slice(0, 5);
}

function renderTaskProgressControl(task) {
  const progress = taskProgressToday(task);
  return `
    <label class="task-progress-control">
      <span class="task-progress-heading"><span>Tiến độ hôm nay</span><output>${progress}%</output></span>
      <input type="range" min="0" max="100" step="5" value="${progress}" style="--progress:${progress}%" data-action="progress" aria-label="Tiến độ hôm nay: ${escapeHTML(task.title)}"${task.completed ? " disabled" : ""} />
    </label>
  `;
}

function renderOverviewTasks() {
  const list = overviewTasks();
  const habitRows = overviewFilter === "upcoming" ? [] : habits.map((habit) => {
    const completedToday = habit.completedDate === localDateString();
    const difficulty = habit.difficulty || "medium";
    return `
      <article class="task-row habit-task-row${completedToday ? " is-habit-complete" : ""}" data-habit-id="${escapeHTML(habit.id)}">
        <button class="check-button habit-task-check${completedToday ? " is-done" : ""}" type="button" data-habit-action="toggle" aria-pressed="${completedToday}" aria-label="${completedToday ? "Bỏ đánh dấu hoàn thành hôm nay" : "Đánh dấu hoàn thành hôm nay"}">${completedToday ? "✓" : ""}</button>
        <div class="task-main">
          <span class="task-name${completedToday ? " is-done" : ""}">${escapeHTML(habit.name)}</span>
          <span class="task-meta"><span class="category-tag">Hằng ngày</span><span class="difficulty-tag">${difficultyLabel(difficulty)} · +${pointsForDifficulty(difficulty)}đ</span><span class="habit-inline-status${completedToday ? " is-done" : ""}">${completedToday ? "Đã làm hôm nay" : "Cần làm hôm nay"}</span></span>
        </div>
        <div class="task-row-actions"><button class="mini-action" type="button" data-habit-action="edit" aria-label="Chỉnh sửa thói quen">✎</button><button class="mini-action" type="button" data-habit-action="delete" aria-label="Xóa thói quen">×</button></div>
      </article>
    `;
  });
  elements.overviewList.innerHTML = `${habitRows.join("")}${list.map((task) => `
    <article class="task-row" data-task-id="${escapeHTML(task.id)}">
      <button class="check-button${task.completed ? " is-done" : ""}" data-action="toggle" aria-label="${task.completed ? "Đánh dấu chưa hoàn thành" : "Đánh dấu hoàn thành"}">${task.completed ? "✓" : ""}</button>
      <div class="task-main">
        <span class="task-name${task.completed ? " is-done" : ""}">${escapeHTML(task.title)}</span>
        <span class="task-meta"><span class="category-tag">${escapeHTML(task.category || "Khác")}</span><span class="task-due${isOverdue(task) ? " overdue" : ""}">${escapeHTML(formatDueDate(task.dueDate))}</span><span class="difficulty-tag">${difficultyLabel(task.difficulty || "medium")} · +${pointsForDifficulty(task.difficulty || "medium")}đ</span><span class="task-priority priority-${escapeHTML(task.priority || "medium")}"><span class="priority-dot"></span>${task.priority === "high" ? "Cao" : task.priority === "low" ? "Thấp" : "Vừa"}</span></span>
        ${renderTaskProgressControl(task)}
      </div>
      <div class="task-row-actions"><button class="mini-action" data-action="edit" aria-label="Chỉnh sửa công việc">✎</button><button class="mini-action" data-action="delete" aria-label="Xóa công việc">×</button></div>
    </article>
  `).join("")}`;
  const hasItems = list.length > 0 || habitRows.length > 0;
  $("#filter-all-count").textContent = String(tasks.length + habits.length);
  $("#overview-empty").classList.toggle("hidden", hasItems);
  elements.overviewList.classList.toggle("hidden", !hasItems);
}

function handleOverviewListAction(event) {
  if (event.target.closest("[data-habit-action]")) handleHabitAction(event);
  else handleTaskAction(event);
}

function renderHabitViews() {
  renderHabits();
  renderOverviewTasks();
}

function renderManageTasks() {
  const query = $("#task-search").value.trim().toLocaleLowerCase("vi");
  const status = $("#status-filter").value;
  const list = sortedTasks().filter((task) => {
    const matchesText = !query || `${task.title} ${task.description || ""} ${task.category || ""}`.toLocaleLowerCase("vi").includes(query);
    const matchesStatus = status === "all" || (status === "done" ? task.completed : !task.completed);
    return matchesText && matchesStatus;
  });

  elements.manageList.innerHTML = list.map((task) => `
    <tr data-task-id="${escapeHTML(task.id)}">
      <td><div class="table-task-title"><button class="check-button table-check${task.completed ? " is-done" : ""}" data-action="toggle" aria-label="${task.completed ? "Đánh dấu chưa hoàn thành" : "Đánh dấu hoàn thành"}">${task.completed ? "✓" : ""}</button><span class="table-task-copy"><strong class="${task.completed ? "is-done" : ""}">${escapeHTML(task.title)}</strong><span>${escapeHTML(task.description || "Không có ghi chú")}</span>${renderTaskProgressControl(task)}</span></div></td>
      <td><span class="table-category">${escapeHTML(task.category || "Khác")}</span></td>
      <td class="${isOverdue(task) ? "task-due overdue" : ""}">${escapeHTML(formatDueDate(task.dueDate))}</td>
      <td><span class="difficulty-label">${difficultyLabel(task.difficulty || "medium")} · +${pointsForDifficulty(task.difficulty || "medium")}</span></td>
      <td><span class="priority-label priority-${escapeHTML(task.priority || "medium")}"><span class="priority-dot"></span>${task.priority === "high" ? "Cao" : task.priority === "low" ? "Thấp" : "Vừa"}</span></td>
      <td><span class="status-label${task.completed ? " done" : ""}">${task.completed ? "Hoàn thành" : "Cần làm"}</span></td>
      <td><div class="table-actions"><button class="mini-action" data-action="edit" aria-label="Chỉnh sửa công việc">✎</button><button class="mini-action" data-action="delete" aria-label="Xóa công việc">×</button></div></td>
    </tr>
  `).join("");
  $("#manage-empty").classList.toggle("hidden", list.length > 0);
  $(".table-wrap").classList.toggle("hidden", list.length === 0);
}

function render() {
  renderStats();
  renderWeeklySummary();
  renderManageTasks();
  renderHabitViews();
  renderRewards();
}

function setSidebarOpen(open) {
  elements.sidebar.classList.toggle("open", open);
  elements.sidebarBackdrop.classList.toggle("hidden", !open);
  $("#menu-button").setAttribute("aria-expanded", String(open));
}

function showView(viewName) {
  const labels = { overview: "Tổng quan", tasks: "Tất cả công việc", habits: "Thói quen", rewards: "Quà & điểm", profile: "Hồ sơ cá nhân" };
  $$(".view-panel").forEach((panel) => panel.classList.toggle("active", panel.id === `${viewName}-view`));
  $$(".nav-link").forEach((button) => button.classList.toggle("active", button.dataset.view === viewName));
  $("#breadcrumb-current").textContent = labels[viewName] || labels.overview;
  setSidebarOpen(false);
  if (viewName === "profile") updateProfileUI();
}

function openTaskModal(task = null) {
  elements.taskForm.reset();
  $("#task-id").value = task?.id || "";
  $("#task-title").value = task?.title || "";
  $("#task-description").value = task?.description || "";
  $("#task-date").value = task?.dueDate || "";
  $("#task-category").value = task?.category || "Học tập";
  $("#task-difficulty").value = task?.difficulty || "medium";
  $("#task-priority").value = task?.priority || "medium";
  $("#task-modal-title").textContent = task ? "Chỉnh sửa công việc" : "Tạo công việc";
  $("#save-task-button").textContent = task ? "Lưu thay đổi" : "Lưu công việc";
  elements.taskModal.classList.remove("hidden");
  window.setTimeout(() => $("#task-title").focus(), 0);
}

function closeModals() {
  $$(".modal-backdrop").forEach((modal) => modal.classList.add("hidden"));
}

async function saveTask(event) {
  event.preventDefault();
  const id = $("#task-id").value;
  const existing = tasks.find((task) => task.id === id);
  const data = {
    title: $("#task-title").value.trim(),
    description: $("#task-description").value.trim(),
    dueDate: $("#task-date").value,
    category: $("#task-category").value,
    difficulty: $("#task-difficulty").value,
    priority: $("#task-priority").value,
    completed: existing?.completed || false,
    createdAt: existing?.createdAt || Date.now(),
    dailyProgress: existing ? taskProgressToday(existing) : 0,
    progressDate: localDateString(),
    ...(existing?.pointsAwarded ? { pointsAwarded: true, earnedPoints: existing.earnedPoints || 0 } : {}),
    ...(existing?.completedAt ? { completedAt: existing.completedAt } : {}),
  };
  if (!data.title) return;

  const button = $("#save-task-button");
  setBusy(button, true, "Đang lưu...");
  try {
    if (firebaseConfigured) {
      if (!currentUser) throw new Error("A signed-in Firebase user is required.");
      if (id) await firebaseModules.updateDoc(getTaskPath(id), data);
      else await firebaseModules.setDoc(firebaseModules.doc(getTaskCollection(), makeId()), data);
    } else {
      if (id) tasks = tasks.map((task) => task.id === id ? { ...data, id } : task);
      else tasks = [{ ...data, id: makeId() }, ...tasks];
      if (!saveDemoTasks()) return;
      render();
    }
    closeModals();
    showToast(id ? "Công việc đã được cập nhật." : "Đã thêm công việc mới.");
  } catch (error) {
    console.error("Could not save task.", error);
    showToast("Không thể lưu công việc. Vui lòng thử lại.", "error");
  } finally {
    setBusy(button, false, "Lưu công việc");
  }
}

async function toggleTask(taskId) {
  const task = tasks.find((item) => item.id === taskId);
  if (!task) return;
  try {
    if (firebaseConfigured) {
      if (!currentUser) throw new Error("A signed-in Firebase user is required.");
      const taskReference = getTaskPath(taskId);
      const userReference = getUserPath();
      const result = await firebaseModules.runTransaction(db, async (transaction) => {
        const taskSnapshot = await transaction.get(taskReference);
        if (!taskSnapshot.exists()) throw new Error("Task no longer exists.");
        const userSnapshot = await transaction.get(userReference);
        const currentTask = taskSnapshot.data();
        const completed = !currentTask.completed;
        const alreadyAwarded = Boolean(currentTask.pointsAwarded);
        const earned = completed && !alreadyAwarded ? pointsForDifficulty(currentTask.difficulty || "medium") : 0;
        const change = {
          completed,
          completedAt: completed ? localDateString() : "",
          dailyProgress: completed ? 100 : 0,
          progressDate: localDateString(),
          ...(!completed && !alreadyAwarded ? { pointsAwarded: true } : {}),
          ...(earned ? { pointsAwarded: true, earnedPoints: earned } : {}),
        };
        const balance = Number(userSnapshot.data()?.points) || 0;
        transaction.update(taskReference, change);
        if (earned) transaction.set(userReference, { points: balance + earned }, { merge: true });
        return { completed, earned, balance: balance + earned };
      });
      profile.points = result.balance;
      updateProfileUI();
      render();
      showToast(result.earned
        ? `Tuyệt vời! +${result.earned} điểm cho công việc này.`
        : result.completed ? "Công việc đã hoàn thành." : "Đã chuyển công việc về cần làm.");
    } else {
      const completed = !task.completed;
      const alreadyAwarded = Boolean(task.pointsAwarded);
      const earned = completed && !alreadyAwarded ? pointsForDifficulty(task.difficulty || "medium") : 0;
      tasks = tasks.map((item) => item.id === taskId ? {
        ...item,
        completed,
        completedAt: completed ? localDateString() : "",
        dailyProgress: completed ? 100 : 0,
        progressDate: localDateString(),
        ...(!completed && !alreadyAwarded ? { pointsAwarded: true } : {}),
        ...(earned ? { pointsAwarded: true, earnedPoints: earned } : {}),
      } : item);
      if (earned) profile.points = (Number(profile.points) || 0) + earned;
      if (!saveDemoTasks() || !saveDemoProfile()) return;
      updateProfileUI();
      render();
      showToast(earned
        ? `Tuyệt vời! +${earned} điểm cho công việc này.`
        : completed ? "Công việc đã hoàn thành." : "Đã chuyển công việc về cần làm.");
    }
  } catch (error) {
    console.error("Could not update task status.", error);
    showToast("Không thể cập nhật trạng thái công việc.", "error");
  }
}

async function updateTaskProgress(taskId, value) {
  const progress = Number(value);
  if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
    showToast("Mức tiến độ phải nằm trong khoảng 0–100%.", "error");
    return;
  }
  const task = tasks.find((item) => item.id === taskId);
  if (!task || task.completed) return;

  const today = localDateString();
  try {
    if (firebaseConfigured) {
      if (!currentUser) throw new Error("A signed-in Firebase user is required.");
      const taskReference = getTaskPath(taskId);
      const userReference = getUserPath();
      const result = await firebaseModules.runTransaction(db, async (transaction) => {
        const taskSnapshot = await transaction.get(taskReference);
        if (!taskSnapshot.exists()) throw new Error("Task no longer exists.");
        const currentTask = taskSnapshot.data();
        if (currentTask.completed) return { skipped: true, earned: 0, balance: Number(profile.points) || 0 };

        const completed = progress === 100;
        const alreadyAwarded = Boolean(currentTask.pointsAwarded);
        const earned = completed && !alreadyAwarded ? pointsForDifficulty(currentTask.difficulty || "medium") : 0;
        let balance = Number(profile.points) || 0;
        if (earned) {
          const userSnapshot = await transaction.get(userReference);
          balance = Number(userSnapshot.data()?.points) || 0;
        }
        transaction.update(taskReference, {
          dailyProgress: progress,
          progressDate: today,
          completed,
          completedAt: completed ? today : "",
          ...(earned ? { pointsAwarded: true, earnedPoints: earned } : {}),
        });
        if (earned) transaction.set(userReference, { points: balance + earned }, { merge: true });
        return { skipped: false, completed, earned, balance: balance + earned };
      });

      if (result.skipped) {
        tasks = tasks.map((item) => item.id === taskId ? { ...item, completed: true, dailyProgress: 100 } : item);
        render();
        return;
      }
      if (result.earned) {
        profile.points = result.balance;
        updateProfileUI();
      }
      render();
      showToast(result.earned
        ? `Tuyệt vời! +${result.earned} điểm cho công việc này.`
        : result.completed ? "Công việc đã hoàn thành." : "Đã cập nhật tiến độ hôm nay.");
    } else {
      const completed = progress === 100;
      const alreadyAwarded = Boolean(task.pointsAwarded);
      const earned = completed && !alreadyAwarded ? pointsForDifficulty(task.difficulty || "medium") : 0;
      tasks = tasks.map((item) => item.id === taskId ? {
        ...item,
        dailyProgress: progress,
        progressDate: today,
        completed,
        completedAt: completed ? today : "",
        ...(earned ? { pointsAwarded: true, earnedPoints: earned } : {}),
      } : item);
      if (earned) profile.points = (Number(profile.points) || 0) + earned;
      if (!saveDemoTasks()) return;
      if (earned && !saveDemoProfile()) return;
      if (earned) updateProfileUI();
      render();
      showToast(earned
        ? `Tuyệt vời! +${earned} điểm cho công việc này.`
        : completed ? "Công việc đã hoàn thành." : "Đã cập nhật tiến độ hôm nay.");
    }
  } catch (error) {
    console.error("Could not update task progress.", error);
    showToast("Không thể cập nhật tiến độ. Vui lòng thử lại.", "error");
  }
}

async function deleteTask(taskId) {
  const task = tasks.find((item) => item.id === taskId);
  if (!task || !window.confirm(`Bạn có chắc muốn xóa "${task.title}" không?`)) return;
  try {
    if (firebaseConfigured) {
      if (!currentUser) throw new Error("A signed-in Firebase user is required.");
      await firebaseModules.deleteDoc(getTaskPath(taskId));
    } else {
      tasks = tasks.filter((item) => item.id !== taskId);
      if (!saveDemoTasks()) return;
      render();
    }
    showToast("Đã xóa công việc.");
  } catch (error) {
    console.error("Could not delete task.", error);
    showToast("Không thể xóa công việc. Vui lòng thử lại.", "error");
  }
}

function handleTaskAction(event) {
  const actionButton = event.target.closest("[data-action]");
  const row = event.target.closest("[data-task-id]");
  if (!actionButton || !row) return;
  const task = tasks.find((item) => item.id === row.dataset.taskId);
  if (!task) return;
  if (actionButton.dataset.action === "toggle") toggleTask(task.id);
  if (actionButton.dataset.action === "edit") openTaskModal(task);
  if (actionButton.dataset.action === "delete") deleteTask(task.id);
}

function handleTaskProgressInput(event) {
  const input = event.target.closest('input[data-action="progress"]');
  if (!input) return;
  input.style.setProperty("--progress", `${input.value}%`);
  input.closest(".task-progress-control").querySelector("output").textContent = `${input.value}%`;
}

function handleTaskProgressChange(event) {
  const input = event.target.closest('input[data-action="progress"]');
  const row = input?.closest("[data-task-id]");
  if (!input || !row) return;
  updateTaskProgress(row.dataset.taskId, input.value);
}

function openRewardModal(reward = null) {
  $("#reward-form").reset();
  $("#reward-id").value = reward?.id || "";
  $("#reward-name").value = reward?.name || "";
  $("#reward-description").value = reward?.description || "";
  $("#reward-cost").value = reward?.cost || "";
  $("#reward-modal-title").textContent = reward ? "Chỉnh sửa phần quà" : "Tạo phần quà";
  $("#save-reward-button").textContent = reward ? "Lưu thay đổi" : "Lưu phần quà";
  $("#reward-modal").classList.remove("hidden");
  window.setTimeout(() => $("#reward-name").focus(), 0);
}

async function saveReward(event) {
  event.preventDefault();
  const id = $("#reward-id").value;
  const existing = rewards.find((reward) => reward.id === id);
  const name = $("#reward-name").value.trim();
  const description = $("#reward-description").value.trim();
  const cost = Number($("#reward-cost").value);
  if (!name || !Number.isSafeInteger(cost) || cost < 1 || cost > 100000) {
    showToast("Nhập tên phần quà và giá từ 1 đến 100.000 điểm.", "error");
    return;
  }
  const data = { name, description, cost, createdAt: existing?.createdAt || Date.now() };
  const button = $("#save-reward-button");
  setBusy(button, true, "Đang lưu...");
  try {
    if (firebaseConfigured) {
      if (!currentUser) throw new Error("A signed-in Firebase user is required.");
      if (id) await firebaseModules.updateDoc(getRewardPath(id), data);
      else await firebaseModules.setDoc(firebaseModules.doc(getRewardCollection(), makeId()), data);
    } else {
      if (id) rewards = rewards.map((reward) => reward.id === id ? { ...data, id } : reward);
      else rewards = [{ ...data, id: makeId() }, ...rewards];
      if (!saveDemoList("minto-demo-rewards", rewards)) return;
      renderRewards();
    }
    closeModals();
    showToast(id ? "Phần quà đã được cập nhật." : "Đã thêm phần quà mới.");
  } catch (error) {
    console.error("Could not save reward.", error);
    showToast("Không thể lưu phần quà. Vui lòng thử lại.", "error");
  } finally {
    setBusy(button, false, "Lưu phần quà");
  }
}

async function deleteReward(reward) {
  if (!window.confirm(`Xóa phần quà "${reward.name}"? Lịch sử đổi trước đó vẫn được giữ.`)) return;
  try {
    if (firebaseConfigured) {
      if (!currentUser) throw new Error("A signed-in Firebase user is required.");
      await firebaseModules.deleteDoc(getRewardPath(reward.id));
    } else {
      rewards = rewards.filter((item) => item.id !== reward.id);
      if (!saveDemoList("minto-demo-rewards", rewards)) return;
      renderRewards();
    }
    showToast("Đã xóa phần quà.");
  } catch (error) {
    console.error("Could not delete reward.", error);
    showToast("Không thể xóa phần quà. Vui lòng thử lại.", "error");
  }
}

async function redeemReward(reward) {
  const balance = Number(profile.points) || 0;
  if (balance < Number(reward.cost)) {
    showToast("Bạn chưa có đủ điểm để đổi phần quà này.", "error");
    return;
  }
  if (!window.confirm(`Đổi "${reward.name}" với ${reward.cost} điểm?`)) return;
  try {
    if (firebaseConfigured) {
      if (!currentUser) throw new Error("A signed-in Firebase user is required.");
      const rewardReference = getRewardPath(reward.id);
      const userReference = getUserPath();
      const redemptionReference = firebaseModules.doc(getRedemptionCollection());
      const remainingPoints = await firebaseModules.runTransaction(db, async (transaction) => {
        const rewardSnapshot = await transaction.get(rewardReference);
        const userSnapshot = await transaction.get(userReference);
        if (!rewardSnapshot.exists()) throw new Error("REWARD_NOT_FOUND");
        const currentReward = rewardSnapshot.data();
        const currentCost = Number(currentReward.cost);
        const currentBalance = Number(userSnapshot.data()?.points) || 0;
        if (currentBalance < currentCost) throw new Error("NOT_ENOUGH_POINTS");
        transaction.update(userReference, { points: currentBalance - currentCost });
        transaction.set(redemptionReference, {
          rewardId: reward.id,
          rewardName: currentReward.name,
          cost: currentCost,
          redeemedAt: firebaseModules.serverTimestamp(),
        });
        return currentBalance - currentCost;
      });
      profile.points = remainingPoints;
      updateProfileUI();
      renderRewards();
    } else {
      profile.points = balance - Number(reward.cost);
      redemptions = [{
        id: makeId(),
        rewardId: reward.id,
        rewardName: reward.name,
        cost: Number(reward.cost),
        redeemedAt: Date.now(),
      }, ...redemptions];
      if (!saveDemoProfile() || !saveDemoList("minto-demo-redemptions", redemptions)) return;
      updateProfileUI();
      renderRewards();
    }
    showToast(`Đã đổi "${reward.name}". Chúc bạn tận hưởng phần thưởng!`);
  } catch (error) {
    if (error.message === "NOT_ENOUGH_POINTS") {
      showToast("Điểm của bạn vừa thay đổi. Hiện chưa đủ điểm để đổi quà.", "error");
      return;
    }
    console.error("Could not redeem reward.", error);
    showToast("Không thể đổi phần quà. Vui lòng thử lại.", "error");
  }
}

function handleRewardAction(event) {
  const button = event.target.closest("[data-reward-action]");
  const card = event.target.closest("[data-reward-id]");
  if (!button || !card) return;
  const reward = rewards.find((item) => item.id === card.dataset.rewardId);
  if (!reward) return;
  if (button.dataset.rewardAction === "edit") openRewardModal(reward);
  if (button.dataset.rewardAction === "delete") deleteReward(reward);
  if (button.dataset.rewardAction === "redeem") redeemReward(reward);
}

function openAuthModal(mode = "login") {
  setAuthMode(mode);
  $("#auth-error").textContent = "";
  elements.authModal.classList.remove("hidden");
}

function setAuthMode(mode) {
  authMode = mode;
  $$(".auth-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.authMode === mode));
  const registering = mode === "register";
  $(".auth-name-field").classList.toggle("hidden", !registering);
  $("#auth-name").required = registering;
  $("#auth-password").autocomplete = registering ? "new-password" : "current-password";
  $("#auth-title").textContent = registering ? "Tạo không gian của bạn" : "Chào mừng trở lại";
  $("#auth-submit").textContent = registering ? "Tạo tài khoản" : "Đăng nhập";
  $("#auth-note").textContent = firebaseConfigured
    ? "Dữ liệu của bạn sẽ được đồng bộ riêng tư trên tài khoản Firebase."
    : "Hãy điền cấu hình Firebase để sử dụng tài khoản và đồng bộ dữ liệu.";
}

function firebaseErrorMessage(error) {
  const messages = {
    "auth/email-already-in-use": "Email này đã được đăng ký.",
    "auth/invalid-email": "Địa chỉ email không hợp lệ.",
    "auth/weak-password": "Mật khẩu cần có ít nhất 6 ký tự.",
    "auth/invalid-credential": "Email hoặc mật khẩu chưa chính xác.",
    "auth/user-not-found": "Không tìm thấy tài khoản với email này.",
    "auth/wrong-password": "Mật khẩu chưa chính xác.",
    "auth/too-many-requests": "Bạn thử quá nhiều lần. Vui lòng đợi một chút.",
    "auth/network-request-failed": "Không thể kết nối mạng. Hãy thử lại.",
    "auth/operation-not-allowed": "Email/mật khẩu chưa được bật trong Firebase Authentication.",
  };
  return messages[error.code] || "Có lỗi xảy ra. Vui lòng kiểm tra cấu hình và thử lại.";
}

async function handleAccountAction() {
  if (!currentUser || !auth) {
    openAuthModal("login");
    return;
  }
  try {
    await firebaseModules.signOut(auth);
    showToast("Bạn đã đăng xuất.");
  } catch (error) {
    console.error("Could not sign out.", error);
    showToast("Không thể đăng xuất. Vui lòng thử lại.", "error");
  }
}

async function submitAuth(event) {
  event.preventDefault();
  if (!firebaseConfigured || !auth) {
    $("#auth-error").textContent = "Chưa kết nối Firebase. Hãy cập nhật firebase-config.js trước khi đăng nhập.";
    return;
  }
  const email = $("#auth-email").value.trim();
  const password = $("#auth-password").value;
  const button = $("#auth-submit");
  setBusy(button, true, "Đang xử lý...");
  $("#auth-error").textContent = "";

  try {
    if (authMode === "register") {
      const credential = await firebaseModules.createUserWithEmailAndPassword(auth, email, password);
      const name = $("#auth-name").value.trim();
      await firebaseModules.updateProfile(credential.user, { displayName: name });
      await firebaseModules.setDoc(firebaseModules.doc(db, "users", credential.user.uid), {
        uid: credential.user.uid,
        name,
        email,
        points: 0,
        createdAt: firebaseModules.serverTimestamp(),
      }, { merge: true });
      closeModals();
      showToast("Tài khoản của bạn đã được tạo.");
    } else {
      await firebaseModules.signInWithEmailAndPassword(auth, email, password);
      closeModals();
      showToast("Đăng nhập thành công. Chào mừng bạn trở lại!");
    }
  } catch (error) {
    console.error("Authentication failed.", error);
    $("#auth-error").textContent = firebaseErrorMessage(error);
  } finally {
    setBusy(button, false, authMode === "register" ? "Tạo tài khoản" : "Đăng nhập");
  }
}

async function loadFirebaseProfile(user) {
  try {
    const reference = firebaseModules.doc(db, "users", user.uid);
    const snapshot = await firebaseModules.getDoc(reference);
    const data = snapshot.exists() ? snapshot.data() : {};
    profile = {
      name: data.name || user.displayName || "",
      email: user.email || "",
      points: Number(data.points) || 0,
    };
    if (!snapshot.exists()) {
      await firebaseModules.setDoc(reference, {
        uid: user.uid,
        name: profile.name,
        email: profile.email,
        points: profile.points,
        createdAt: firebaseModules.serverTimestamp(),
      }, { merge: true });
    }
    updateProfileUI();
  } catch (error) {
    console.error("Could not load the user profile.", error);
    showToast("Không thể tải hồ sơ. Hãy kiểm tra Firestore Rules.", "error");
    profile = { name: user.displayName || "", email: user.email || "", points: 0 };
    updateProfileUI();
  }
}

function watchFirebaseProfile(user) {
  if (unsubscribeProfile) unsubscribeProfile();
  unsubscribeProfile = firebaseModules.onSnapshot(
    getUserPath(),
    (snapshot) => {
      const data = snapshot.exists() ? snapshot.data() : {};
      profile = {
        ...profile,
        name: data.name || user.displayName || "",
        email: user.email || "",
        points: Number(data.points) || 0,
      };
      updateProfileUI();
      renderRewards();
    },
    (error) => {
      console.error("Could not sync the user profile.", error);
      showToast("Không thể đồng bộ điểm. Kiểm tra Firestore Rules.", "error");
    },
  );
}

function watchFirebaseTasks(user) {
  if (unsubscribeTasks) unsubscribeTasks();
  unsubscribeTasks = firebaseModules.onSnapshot(
    getTaskCollection(),
    (snapshot) => {
      tasks = snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
      render();
    },
    (error) => {
      console.error("Could not load tasks from Firestore.", error);
      showToast("Không thể tải công việc. Kiểm tra Firestore Rules và kết nối mạng.", "error");
    },
  );
}

function watchFirebaseHabits() {
  if (unsubscribeHabits) unsubscribeHabits();
  unsubscribeHabits = firebaseModules.onSnapshot(
    getHabitCollection(),
    (snapshot) => {
      habits = snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
      renderHabitViews();
    },
    (error) => {
      console.error("Could not load habits from Firestore.", error);
      showToast("Không thể tải thói quen. Kiểm tra Firestore Rules.", "error");
    },
  );
}

function watchFirebaseRewards() {
  if (unsubscribeRewards) unsubscribeRewards();
  unsubscribeRewards = firebaseModules.onSnapshot(
    getRewardCollection(),
    (snapshot) => {
      rewards = snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
      renderRewards();
    },
    (error) => {
      console.error("Could not load rewards from Firestore.", error);
      showToast("Không thể tải phần quà. Kiểm tra Firestore Rules.", "error");
    },
  );
}

function watchFirebaseRedemptions() {
  if (unsubscribeRedemptions) unsubscribeRedemptions();
  unsubscribeRedemptions = firebaseModules.onSnapshot(
    getRedemptionCollection(),
    (snapshot) => {
      redemptions = snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
      renderRewards();
    },
    (error) => {
      console.error("Could not load redemption history from Firestore.", error);
      showToast("Không thể tải lịch sử đổi quà. Kiểm tra Firestore Rules.", "error");
    },
  );
}

async function initializeFirebase() {
  try {
    firebaseModules = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js").then(async (appModule) => ({
      ...appModule,
      ...(await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js")),
      ...(await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js")),
    }));
    const app = firebaseModules.initializeApp(firebaseConfig);
    auth = firebaseModules.getAuth(app);
    db = firebaseModules.getFirestore(app);
    $("#storage-label").textContent = "Đồng bộ Firebase";
    $("#auth-description").textContent = "Đăng nhập bằng Firebase để đồng bộ dữ liệu riêng tư.";

    firebaseModules.onAuthStateChanged(auth, async (user) => {
      currentUser = user;
      $("#auth-gate").classList.toggle("hidden", Boolean(user));
      if (!user) {
        if (unsubscribeTasks) unsubscribeTasks();
        if (unsubscribeHabits) unsubscribeHabits();
        if (unsubscribeProfile) unsubscribeProfile();
        if (unsubscribeRewards) unsubscribeRewards();
        if (unsubscribeRedemptions) unsubscribeRedemptions();
        unsubscribeTasks = null;
        unsubscribeHabits = null;
        unsubscribeProfile = null;
        unsubscribeRewards = null;
        unsubscribeRedemptions = null;
        tasks = [];
        habits = [];
        rewards = [];
        redemptions = [];
        profile = { name: "", email: "" };
        profile.points = 0;
        updateProfileUI();
        render();
        $("#auth-description").textContent = "Đăng nhập bằng Firebase để đồng bộ dữ liệu riêng tư.";
        return;
      }
      $("#auth-description").textContent = `Đang đăng nhập với ${user.email || "tài khoản Firebase"}.`;
      closeModals();
      await loadFirebaseProfile(user);
      watchFirebaseProfile(user);
      watchFirebaseTasks(user);
      watchFirebaseHabits();
      watchFirebaseRewards();
      watchFirebaseRedemptions();
    });
  } catch (error) {
    console.error("Firebase could not be initialized.", error);
    $("#storage-label").textContent = "Lỗi kết nối Firebase";
    $("#auth-gate").classList.remove("hidden");
    showToast("Không thể kết nối Firebase. Kiểm tra cấu hình hoặc kết nối mạng.", "error");
  }
}

function setDateLabels() {
  const now = new Date();
  $("#today-label").textContent = new Intl.DateTimeFormat("vi-VN", { weekday: "short", day: "numeric", month: "short" }).format(now);
  $("#date-label").textContent = new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "long", year: "numeric" }).format(now);
  $("#weekday-label").textContent = new Intl.DateTimeFormat("vi-VN", { weekday: "long" }).format(now).toLocaleUpperCase("vi");
}

function scheduleDailyRefresh() {
  const now = new Date();
  const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  window.setTimeout(() => {
    setDateLabels();
    render();
    scheduleDailyRefresh();
  }, nextDay.getTime() - now.getTime());
}

function bindEvents() {
  $$(".nav-link").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
  $$("[data-navigate]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.navigate)));
  $("#points-chip").addEventListener("click", () => showView("rewards"));
  $("#add-task-main").addEventListener("click", () => openTaskModal());
  $("#add-task-list").addEventListener("click", () => openTaskModal());
  $("#empty-add-button").addEventListener("click", () => openTaskModal());
  $("#task-form").addEventListener("submit", saveTask);
  $("#add-habit-page").addEventListener("click", () => openHabitModal());
  $("#overview-add-habit").addEventListener("click", () => openHabitModal());
  $("#empty-add-habit").addEventListener("click", () => openHabitModal());
  elements.habitForm.addEventListener("submit", saveHabit);
  elements.habitList.addEventListener("click", handleHabitAction);
  $("#add-reward-page").addEventListener("click", () => openRewardModal());
  $("#empty-add-reward").addEventListener("click", () => openRewardModal());
  $("#reward-form").addEventListener("submit", saveReward);
  $("#reward-list").addEventListener("click", handleRewardAction);
  elements.overviewList.addEventListener("click", handleOverviewListAction);
  elements.manageList.addEventListener("click", handleTaskAction);
  [elements.overviewList, elements.manageList].forEach((list) => {
    list.addEventListener("input", handleTaskProgressInput);
    list.addEventListener("change", handleTaskProgressChange);
  });
  $("#task-search").addEventListener("input", renderManageTasks);
  $("#status-filter").addEventListener("change", renderManageTasks);
  $$(".filter-chip").forEach((button) => button.addEventListener("click", () => {
    overviewFilter = button.dataset.filter;
    $$(".filter-chip").forEach((chip) => chip.classList.toggle("active", chip === button));
    renderOverviewTasks();
  }));
  $$(".close-modal").forEach((button) => button.addEventListener("click", closeModals));
  $$(".modal-backdrop").forEach((backdrop) => backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) closeModals();
  }));
  $("#auth-form").addEventListener("submit", submitAuth);
  $$(".auth-tab").forEach((button) => button.addEventListener("click", () => setAuthMode(button.dataset.authMode)));
  $("#gate-login").addEventListener("click", () => openAuthModal("login"));
  $("#auth-action").addEventListener("click", handleAccountAction);
  $("#sidebar-logout").addEventListener("click", handleAccountAction);
  $("#account-button").addEventListener("click", () => showView("profile"));
  $("#top-user-button").addEventListener("click", () => showView("profile"));
  $("#search-focus").addEventListener("click", () => {
    showView("tasks");
    $("#task-search").focus();
  });
  $("#menu-button").addEventListener("click", () => setSidebarOpen(!elements.sidebar.classList.contains("open")));
  elements.sidebarBackdrop.addEventListener("click", () => setSidebarOpen(false));
  $("#profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = $("#profile-name").value.trim();
    if (!name) {
      $("#profile-message").textContent = "Vui lòng nhập tên hiển thị.";
      return;
    }
    $("#profile-message").textContent = "";
    try {
      if (firebaseConfigured) {
        if (!currentUser) throw new Error("A signed-in Firebase user is required.");
        await firebaseModules.updateProfile(currentUser, { displayName: name });
        await firebaseModules.setDoc(firebaseModules.doc(db, "users", currentUser.uid), { name, email: currentUser.email }, { merge: true });
        profile.name = name;
      } else {
        profile.name = name;
        localStorage.setItem("minto-demo-profile", JSON.stringify(profile));
      }
      updateProfileUI();
      $("#profile-message").textContent = "Đã lưu thay đổi.";
      showToast("Hồ sơ đã được cập nhật.");
    } catch (error) {
      console.error("Could not update the profile.", error);
      $("#profile-message").textContent = "Không thể lưu thay đổi.";
      showToast("Không thể cập nhật hồ sơ. Vui lòng thử lại.", "error");
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeModals();
      setSidebarOpen(false);
    }
  });
}

async function initialize() {
  setDateLabels();
  bindEvents();
  scheduleDailyRefresh();

  if (firebaseConfigured) {
    $("#storage-label").textContent = "Đang kết nối Firebase";
    $("#auth-description").textContent = "Đang kết nối tài khoản Firebase.";
    await initializeFirebase();
  } else {
    tasks = loadDemoTasks();
    habits = loadDemoList("minto-demo-habits");
    rewards = loadDemoList("minto-demo-rewards");
    redemptions = loadDemoList("minto-demo-redemptions");
    try {
      const savedProfile = JSON.parse(localStorage.getItem("minto-demo-profile") || "null");
      if (savedProfile && typeof savedProfile.name === "string") {
        profile = { ...profile, ...savedProfile, points: Number(savedProfile.points) || 0 };
      }
    } catch (error) {
      console.error("Could not read demo profile.", error);
    }
    $("#auth-description").textContent = "Đang sử dụng không gian demo trên thiết bị này.";
    updateProfileUI();
    render();
  }
}

initialize();
