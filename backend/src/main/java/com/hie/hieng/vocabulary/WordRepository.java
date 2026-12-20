package com.hie.hieng.vocabulary;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WordRepository extends JpaRepository<Word, Long> {

	List<Word> findAllByOrderByDeckIdAscIdAsc();

	List<Word> findByDeckIdOrderByIdAsc(Long deckId);
}

