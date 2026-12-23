import { run as runAnswers } from "./exercises/answers.js";
import { run as runDialogue } from "./exercises/dialogue.js";
import { run as runFrames } from "./exercises/frames.js";
import { run as runListen } from "./exercises/listen.js";
import { run as runReading } from "./exercises/reading.js";
import { run as runWords } from "./exercises/words.js";

export const STAGES = [
  { id: "words", title: "單字卡", hint: "聽發音、看音節和重音、跟著唸", run: runWords },
  { id: "frames", title: "萬用句型", hint: "把單字放進句型，變成一句話", run: runFrames },
  { id: "listen", title: "聽對方說", hint: "先聽，再選出對方的意思", run: runListen },
  { id: "answers", title: "你來回答", hint: "看中文情境，用短句說出來", run: runAnswers },
  { id: "dialogue", title: "對話扮演", hint: "照劇本跟對方一來一往", run: runDialogue },
  { id: "reading", title: "閱讀", hint: "看懂表單、告示和價目表", run: runReading },
];
