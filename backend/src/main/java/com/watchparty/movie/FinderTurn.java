package com.watchparty.movie;

import java.util.regex.Pattern;

final class FinderTurn {
    enum Kind { GREETING, NEW, OTHER, CORRECTION, COUNT_UNKNOWN, EPISODES, SEASONS, MOVIES, TITLE, YEAR, CAST, CLUE }

    private static Pattern re(String p) { return Pattern.compile("^(?:" + p + ")\\b"); }
    private static final Pattern GREETING = Pattern.compile("^(?:hi|hello|hey|chao|xin chao|chao ban|chao thom|alo|cam on|thanks)(?: (?:nha|nhe|ban|a|thom|bot))*$");
    private static final Pattern OTHER = Pattern.compile("^(?:doi phim|bo khac|phim khac|tim phim khac|tim bo khac|tim bo phim khac|another (?:movie|film)|chu de moi)(?: (?:di|nha|nhe|a|ban|oi|thom))*$");
    private static final Pattern CORRECTION = re("khong phai|khong dung|y (?:toi|minh|em) la|(?:toi |minh |em )?nho them|them mot chi tiet|ban (?:cu hon|moi hon|dau tien|goc|khac|\\d{4})|phan (?:dau|hai|ba|\\d+)");
    private static final Pattern COUNT = re("(?:(?:phim|anime|bo|bo phim|series) (?:nay|do|kia) )?(?:co )?(?:may|bao nhieu|tong bao nhieu) (?:bo|phim|tap|phan|mua|movie|season|episode)");
    private static final Pattern NEW = re("(?:(?:cai|mot|bo) )*phim (?:gi ma|gi co|nao ma|nao co|khac|ma co|noi ve|ke ve)" +
        "|(?:co|con) (?:bo )?phim (?:gi|nao|khac)|(?:co|con) bo (?:gi ma|nao ma)" +
        "|(?:minh |toi |tui |em )?(?:muon |can )?tim (?:mot |bo )?phim|doi phim|chu de moi|another (?:movie|film)" +
        "|(?:(?:toi|minh|tui|em) )?(?:thich|dang tim|muon tim|dang nho|nho) " +
        "(?:den )?(?:(?:cai|mot|bo) )*(?:phim|phim bo) (?:co|ma|ve|noi ve|ke ve)");
    private static final Pattern FACT_PREFIX = re("(?:(?:phim|anime|bo|bo phim|series) (?:nay|do|kia) )?(?:ten (?:gi|la gi)|ra mat nam nao|phat hanh nam nao|nam nao|dien vien (?:la ai|nao|chinh)|ai dong|ai thu vai)");

    static Kind route(String text) {
        String n = SmartMovieSearch.normalize(text).replaceFirst("^(?:ban oi|thom oi) ", "");
        if (GREETING.matcher(n).matches()) return Kind.GREETING;
        if (OTHER.matcher(n).matches()) return Kind.OTHER;
        if (CORRECTION.matcher(n).find()) return Kind.CORRECTION;
        var c = COUNT.matcher(n);
        if (c.find()) {
            String m=c.group();
            if (m.matches(".* (?:tap|episode)$")) return Kind.EPISODES;
            if (m.matches(".* (?:mua|season)$")) return Kind.SEASONS;
            if ((m.endsWith(" phim") || m.endsWith(" movie")) && n.contains("dien anh")) return Kind.MOVIES;
            return Kind.COUNT_UNKNOWN;
        }
        var f = FACT_PREFIX.matcher(n);
        if (f.find()) {
            String m=f.group();
            if (m.contains("ten ")) return Kind.TITLE;
            if (m.contains("nam nao")) return Kind.YEAR;
            return Kind.CAST;
        }
        if (NEW.matcher(n).find() && !n.matches(".*\\bphim (?:nay|do|kia)\\b.*")) return Kind.NEW;
        return Kind.CLUE;
    }

    static boolean isFact(Kind kind) {
        return switch(kind) {
            case COUNT_UNKNOWN, EPISODES, SEASONS, MOVIES, TITLE, YEAR, CAST -> true;
            default -> false;
        };
    }

    static boolean pointsToCurrent(String text) {
        return re("(?:phim|bo|bo phim|nhan vat|nam chinh|nu chinh) (?:nay|do|kia)").matcher(SmartMovieSearch.normalize(text)).find();
    }

    static boolean looksIndependent(String text) {
        String n = SmartMovieSearch.normalize(text);
        return !pointsToCurrent(text) && n.split(" ").length >= 7;
    }

    private FinderTurn() {}
}
