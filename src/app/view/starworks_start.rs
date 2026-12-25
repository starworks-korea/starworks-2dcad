//! 스타캐드 크래프트 2D CAD의 웹판 시작 화면입니다. 원본의 시작 화면은 거의 매주
//! 바뀌므로, 그 코드를 고치지 않고 이 파일로 대신해 병합 충돌을 줄입니다.

use super::*;
use iced::widget::column;

const SOURCE: &str = "https://github.com/starworks-korea/starworks-2dcad";
const ISSUES: &str = "https://github.com/starworks-korea/starworks-2dcad/issues";
const UPSTREAM: &str = "https://github.com/HakanSeven12/OpenCADStudio";

fn action<'a>(label: String, msg: Message, primary: bool) -> Element<'a, Message> {
    button(
        text(label)
            .size(16)
            .width(Fill)
            .align_x(iced::alignment::Horizontal::Center),
    )
    .width(iced::Length::Fixed(200.0))
    .padding([12, 16])
    .style(if primary {
        button::primary
    } else {
        button::secondary
    })
    .on_press(msg)
    .into()
}

fn link(url: &str) -> Message {
    Message::FileOpen(FileOpenMsg::OpenUrl(url.to_string()))
}

/// `recent` is the upstream panel; it is `None` while the list is empty.
pub(super) fn page<'a>(recent: Option<Element<'a, Message>>) -> Element<'a, Message> {
    let row = |items: Vec<Element<'a, Message>>| {
        iced::widget::Row::with_children(items)
            .spacing(12)
            .wrap()
            .vertical_spacing(12.0)
    };
    let welcome = column![
        text("스타캐드 크래프트 2D CAD").size(34).style(start_primary_style),
        text("DWG · DXF 도면을 새로 그리고, 열어서 고치고, 저장합니다.")
            .size(15)
            .style(start_muted_style),
        Space::new().height(iced::Length::Fixed(14.0)),
        row(vec![
            action(crate::tr!("start", "new-drawing"), Message::Tab(TabMsg::New), true),
            action(
                crate::tr!("start", "open-file"),
                Message::FileOpen(FileOpenMsg::OpenFile),
                true,
            ),
        ]),
        row(vec![
            action(crate::tr!("action", "options"), Message::Options(OptionsMsg::Open), false),
            action(crate::tr!("start", "send-feedback"), link(ISSUES), false),
        ]),
        Space::new().height(iced::Length::Fixed(14.0)),
        row(vec![
            action("소스 · 라이선스 (GPL-3.0)".to_string(), link(SOURCE), false),
            action("원본 Open CAD Studio".to_string(), link(UPSTREAM), false),
        ]),
    ]
    .spacing(12)
    .align_x(iced::alignment::Horizontal::Center);

    let body = iced::widget::Row::with_children(
        recent
            .into_iter()
            .chain([container(welcome).center_x(Fill).center_y(Fill).into()]),
    )
    .spacing(16)
    .height(Fill);
    container(body)
        .style(|theme: &Theme| container::Style {
            background: Some(Background::Color(crate::ui::style::chrome::page(theme))),
            ..Default::default()
        })
        .padding(16)
        .width(Fill)
        .height(Fill)
        .into()
}
