import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Camera,
  Check,
  Dumbbell,
  Leaf,
  ScanLine,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";

const features = [
  [
    Camera,
    "Сканиране на храна",
    "Снимай храненето си, прегледай разпознатите продукти и коригирай порциите преди запис.",
  ],
  [
    UtensilsCrossed,
    "Пълна хранителна картина",
    "Проследявай макронутриенти, витамини, минерали, източници и приблизителни стойности на едно място.",
  ],
  [
    Dumbbell,
    "Персонализирани тренировки",
    "Следвай гъвкав план с ясни упражнения, предишни резултати и препоръки за възстановяване.",
  ],
  [
    BarChart3,
    "Силов прогрес",
    "Сравнявай тежест, повторения, тренировъчен обем и лични рекорди за всяко упражнение.",
  ],
  [
    Activity,
    "Цялостен прогрес",
    "Разглеждай хранене, активност, постоянство, снимки и измервания без оценки на външния вид.",
  ],
  [
    Sparkles,
    "Всеки ден по-подходящ план",
    "Записаното хранене, тренировките и възстановяването оформят практични препоръки за следващия ден.",
  ],
] as const;

export function Landing() {
  return (
    <div className="marketing">
      <header className="marketing-nav">
        <Link href="/" className="brand" style={{ padding: 0 }}>
          <span className="brand-mark">
            <Leaf size={19} />
          </span>
          FormUp
        </Link>
        <nav className="marketing-links" aria-label="Основна навигация">
          <a href="#how">Как работи</a>
          <a href="#features">Възможности</a>
          <a href="#pricing">Цени</a>
          <Link href="/login">Вход</Link>
          <Link className="btn" href="/register">
            Създай своя план
          </Link>
        </nav>
      </header>
      <main>
        <section className="hero">
          <div>
            <span className="eyebrow">
              Един адаптивен помощник за всеки ден
            </span>
            <h1>
              Твоето хранене. Твоите тренировки. Един интелигентен треньор.
            </h1>
            <p>
              Сканирай храната си, проследявай витамините и минералите,
              подобрявай тренировките си и получавай персонализиран план, който
              се адаптира към теб всеки ден.
            </p>
            <div className="hero-actions">
              <Link className="btn" href="/register">
                Създай моя план
              </Link>
              <a className="btn secondary" href="#how">
                Виж как работи
              </a>
            </div>
            <div className="quick-actions">
              <span className="small muted">
                <Check
                  size={15}
                  style={{
                    display: "inline",
                    verticalAlign: "middle",
                    color: "#168252",
                  }}
                />{" "}
                Без плащане по време на настройката
              </span>
              <span className="small muted">
                <Check
                  size={15}
                  style={{
                    display: "inline",
                    verticalAlign: "middle",
                    color: "#168252",
                  }}
                />{" "}
                Ти контролираш важните промени
              </span>
            </div>
          </div>
          <div className="hero-visual">
            <Image
              src="/images/meal.jpg"
              width={900}
              height={1100}
              className="hero-photo"
              alt="Балансирана купа със сьомга и зеленчуци"
              preload
            />
            <div className="floating-card top">
              <span className="badge">
                <ScanLine size={13} />
                Храненето е разпознато
              </span>
              <strong style={{ display: "block", fontSize: 18, marginTop: 12 }}>
                Купа със сьомга и киноа
              </strong>
              <span className="small muted">
                6 продукта · готово за преглед
              </span>
            </div>
            <div className="floating-card bottom">
              <span className="small muted">Фокус за утре</span>
              <strong
                style={{ display: "block", fontSize: 18, margin: "7px 0" }}
              >
                Възстановяване и магнезий
              </strong>
              <div className="progress">
                <i style={{ width: "72%" }} />
              </div>
            </div>
          </div>
        </section>

        <section
          className="marketing-section"
          id="how"
          style={{ background: "#eef4ef" }}
        >
          <div className="marketing-inner demo">
            <Image
              src="/images/meal.jpg"
              width={900}
              height={700}
              className="demo-img"
              alt="Балансирано хранене, готово за сканиране"
            />
            <div>
              <span className="eyebrow">От снимка до полезна насока</span>
              <h2 className="marketing-title">
                От снимка до полезна хранителна информация.
              </h2>
              <div className="steps">
                {[
                  ["Снимай храненето", "Използвай камерата или качи снимка."],
                  [
                    "Прегледай продуктите",
                    "Коригирай храните, количествата и начина на приготвяне.",
                  ],
                  [
                    "Разбери хранителната стойност",
                    "Виж приблизителни макронутриенти, витамини и минерали.",
                  ],
                  [
                    "Получи следваща стъпка",
                    "Открий храни, които допълват храненето и целия ти ден.",
                  ],
                ].map((item, index) => (
                  <div className="step" key={item[0]}>
                    <span>{index + 1}</span>
                    <div>
                      <h3>{item[0]}</h3>
                      <p>{item[1]}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="marketing-section" id="features">
          <div className="marketing-inner">
            <span className="eyebrow">Едно свързано преживяване</span>
            <h2 className="marketing-title">
              Всичко работи заедно, защото и денят ти е цялостен.
            </h2>
            <p className="marketing-lead">
              Тренировката влияе на насоките за възстановяване. Хранителните
              тенденции оформят идеите за храна. Обратната ти връзка подобрява
              плана за утре.
            </p>
            <div className="marketing-grid">
              {features.map(([Icon, title, body]) => (
                <article className="feature-card" key={title}>
                  <Icon size={25} />
                  <h3>{title}</h3>
                  <p>{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          className="marketing-section"
          style={{ background: "#173c2b", color: "white" }}
        >
          <div className="marketing-inner demo">
            <div>
              <span className="eyebrow" style={{ color: "#7bdda5" }}>
                Всеки ден по-персонализиран план
              </span>
              <h2 className="marketing-title">
                Утрешният ти план, съобразен с днешния ден.
              </h2>
              <p className="marketing-lead" style={{ color: "#bdd0c4" }}>
                FormUp използва записаното хранене, физическата активност,
                силовия прогрес и възстановяването, за да подготви разбираеми
                препоръки за следващия ден. Просто избери утре от календара.
              </p>
              <Link
                href="/register"
                className="btn"
                style={{
                  background: "#e7f7ed",
                  color: "#143d29",
                  marginTop: 20,
                }}
              >
                Виж своя дневен план
              </Link>
            </div>
            <div
              className="card"
              style={{
                background: "#204c37",
                borderColor: "#37654f",
                color: "white",
              }}
            >
              <span className="badge">Утре · предварителен план</span>
              <h3 style={{ fontSize: 24 }}>
                Запази основните упражнения. Остави време за възстановяване.
              </h3>
              {[
                [
                  "Хранене",
                  "Добави бобови храни към вечерята",
                  "Фибри и магнезий",
                ],
                [
                  "Тренировка",
                  "Една допълнителна серия по-малко",
                  "По-висока отчетена умора",
                ],
                [
                  "Възстановяване",
                  "Поддържай леко кардио",
                  "Подготовка за следващата силова тренировка",
                ],
              ].map((item) => (
                <div
                  className="list-item"
                  key={item[0]}
                  style={{ borderColor: "#3b6551" }}
                >
                  <div>
                    <strong>{item[0]}</strong>
                    <div className="small" style={{ color: "#c0d4c7" }}>
                      {item[1]}
                    </div>
                  </div>
                  <span className="tiny" style={{ color: "#a8c3b2" }}>
                    {item[2]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="marketing-section" id="pricing">
          <div className="marketing-inner demo">
            <div>
              <span className="eyebrow">Лесен абонамент</span>
              <h2 className="marketing-title">
                Един план. Цялото FormUp преживяване.
              </h2>
              <p className="marketing-lead">
                Избери месечна гъвкавост или спести с годишен абонамент. Можеш
                да се откажеш по всяко време от настройките.
              </p>
            </div>
            <div className="price-card">
              <span className="badge">Най-изгодно · годишно</span>
              <div style={{ marginTop: 20 }}>
                <span className="price">59,99 €</span>
                <span style={{ color: "#bad0c3" }}> / година</span>
              </div>
              <p style={{ color: "#bad0c3" }}>
                Предлага се и месечен план за 9,99 €
              </p>
              <ul>
                {[
                  "Сканиране на храна и хранителен анализ",
                  "Персонализиран тренировъчен план",
                  "Силова статистика и прогрес",
                  "Дневни персонализирани препоръки",
                  "Седмични и месечни доклади",
                ].map((item) => (
                  <li key={item}>
                    <Check
                      size={16}
                      style={{
                        display: "inline",
                        verticalAlign: "middle",
                        marginRight: 9,
                        color: "#70dda0",
                      }}
                    />
                    {item}
                  </li>
                ))}
              </ul>
              <Link
                href="/onboarding"
                className="btn"
                style={{ width: "100%", background: "white", color: "#173c2b" }}
              >
                Започни персонализацията
              </Link>
            </div>
          </div>
        </section>

        <section className="marketing-section faq">
          <div className="marketing-inner">
            <span className="eyebrow">Често задавани въпроси</span>
            <h2 className="marketing-title">Какво е добре да знаеш.</h2>
            {[
              [
                "FormUp медицинска или диагностична услуга ли е?",
                "Не. FormUp показва приблизителни стойности и общи насоки за благосъстояние. Не поставя диагнози и не заменя професионална помощ.",
              ],
              [
                "Мога ли да коригирам сканирано хранене?",
                "Да. Можеш да прегледаш и промениш всяка разпозната храна, количество и начин на приготвяне преди запис.",
              ],
              [
                "Планът променя ли се без мое знание?",
                "Малките препоръки се обновяват естествено. Значимите промени в целите или натоварването изискват твое потвърждение.",
              ],
              [
                "Има ли подходящо преживяване за непълнолетни?",
                "Да. За потребители под 18 години FormUp насърчава балансирано хранене, приятно движение и възстановяване без ограничителни цели и сравнения на тялото.",
              ],
              [
                "Мога ли да прекратя абонамента?",
                "Да. Абонаментът се управлява от настройките чрез защитения портал на Stripe.",
              ],
            ].map((item) => (
              <details key={item[0]}>
                <summary>{item[0]}</summary>
                <p>{item[1]}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="marketing-section" style={{ textAlign: "center" }}>
          <div className="marketing-inner">
            <span className="eyebrow">Започни оттам, където си</span>
            <h2 className="marketing-title" style={{ marginInline: "auto" }}>
              Създай план, който се адаптира към теб.
            </h2>
            <p className="marketing-lead" style={{ marginInline: "auto" }}>
              Кратка персонализация, ясен първи план и контрол върху важните
              промени.
            </p>
            <Link className="btn" href="/register" style={{ marginTop: 22 }}>
              Създай моя план
            </Link>
          </div>
        </section>
      </main>
      <footer className="footer">
        <div className="footer-inner">
          <div>
            <div className="brand" style={{ padding: 0 }}>
              <span className="brand-mark">
                <Leaf size={18} />
              </span>
              FormUp
            </div>
            <p
              className="small"
              style={{ color: "#9db4a6", maxWidth: 360, lineHeight: 1.6 }}
            >
              Хранене, движение и възстановяване — свързани с контекст.
            </p>
          </div>
          <div>
            <Link href="/privacy">Поверителност</Link>
            <Link href="/terms">Условия</Link>
            <Link href="/login">Вход</Link>
            <p className="tiny" style={{ color: "#839c8c", marginTop: 30 }}>
              © 2026 FormUp. Всички права запазени.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
